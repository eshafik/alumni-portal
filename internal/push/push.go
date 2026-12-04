// Package push sends Firebase Cloud Messaging web-push notifications by *topic*, so a new
// notice/event/job costs one HTTPS request no matter how many members there are — Google does
// the fan-out. Devices are subscribed/unsubscribed to topics per the member's preferences.
//
// Google OAuth for the service account is done with the stdlib (RS256 JWT → access token), so no
// Google SDK dependency is needed.
package push

import (
	"bytes"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"sync"
	"time"
)

type serviceAccount struct {
	ProjectID   string `json:"project_id"`
	ClientEmail string `json:"client_email"`
	PrivateKey  string `json:"private_key"`
	TokenURI    string `json:"token_uri"`
}

// Client is nil-safe: a nil *Client (FCM not configured) turns every call into a no-op.
type Client struct {
	sa   serviceAccount
	key  *rsa.PrivateKey
	http *http.Client

	mu      sync.Mutex
	token   string
	expires time.Time
}

// New loads the service-account JSON. Returns (nil, nil) when path is empty (push disabled).
func New(path string) (*Client, error) {
	if path == "" {
		return nil, nil
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var sa serviceAccount
	if err := json.Unmarshal(raw, &sa); err != nil {
		return nil, err
	}
	block, _ := pem.Decode([]byte(sa.PrivateKey))
	if block == nil {
		return nil, errors.New("push: service account private_key is not PEM")
	}
	k, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		return nil, err
	}
	rsaKey, ok := k.(*rsa.PrivateKey)
	if !ok {
		return nil, errors.New("push: service account key is not RSA")
	}
	if sa.TokenURI == "" {
		sa.TokenURI = "https://oauth2.googleapis.com/token"
	}
	return &Client{sa: sa, key: rsaKey, http: &http.Client{Timeout: 15 * time.Second}}, nil
}

func (c *Client) ProjectID() string { return c.sa.ProjectID }

func b64(b []byte) string { return base64.RawURLEncoding.EncodeToString(b) }

// accessToken returns a cached OAuth token for the FCM scope, refreshing 5 min before expiry.
func (c *Client) accessToken() (string, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.token != "" && time.Now().Before(c.expires) {
		return c.token, nil
	}
	now := time.Now()
	header := b64([]byte(`{"alg":"RS256","typ":"JWT"}`))
	claims, _ := json.Marshal(map[string]any{
		"iss": c.sa.ClientEmail, "scope": "https://www.googleapis.com/auth/firebase.messaging",
		"aud": c.sa.TokenURI, "iat": now.Unix(), "exp": now.Add(time.Hour).Unix(),
	})
	unsigned := header + "." + b64(claims)
	sum := sha256.Sum256([]byte(unsigned))
	sig, err := rsa.SignPKCS1v15(rand.Reader, c.key, crypto.SHA256, sum[:])
	if err != nil {
		return "", err
	}
	resp, err := c.http.PostForm(c.sa.TokenURI, url.Values{
		"grant_type": {"urn:ietf:params:oauth:grant-type:jwt-bearer"},
		"assertion":  {unsigned + "." + b64(sig)},
	})
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	var out struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int    `json:"expires_in"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil || out.AccessToken == "" {
		return "", fmt.Errorf("push: token exchange failed (HTTP %d)", resp.StatusCode)
	}
	c.token = out.AccessToken
	c.expires = now.Add(time.Duration(out.ExpiresIn)*time.Second - 5*time.Minute)
	return c.token, nil
}

func (c *Client) post(endpoint string, body any, iid bool) ([]byte, error) {
	tok, err := c.accessToken()
	if err != nil {
		return nil, err
	}
	buf, _ := json.Marshal(body)
	req, _ := http.NewRequest(http.MethodPost, endpoint, bytes.NewReader(buf))
	req.Header.Set("Authorization", "Bearer "+tok)
	req.Header.Set("Content-Type", "application/json")
	if iid {
		req.Header.Set("access_token_auth", "true") // Instance ID API: accept the OAuth token
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	out, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode >= 300 {
		return nil, fmt.Errorf("push: %s -> HTTP %d: %.500s", endpoint, resp.StatusCode, out)
	}
	return out, nil
}

// SendToTopic sends a data-only message; the site's service worker (web/public/push-sw.js)
// turns it into the visible notification.
func (c *Client) SendToTopic(topic string, data map[string]string) error {
	if c == nil {
		return nil
	}
	_, err := c.post("https://fcm.googleapis.com/v1/projects/"+c.sa.ProjectID+"/messages:send", map[string]any{
		"message": map[string]any{
			"topic":   topic,
			"data":    data,
			"webpush": map[string]any{"headers": map[string]string{"Urgency": "high", "TTL": "86400"}},
		},
	}, false)
	return err
}

// Subscribe / Unsubscribe add or remove device tokens to a topic (max 1000 tokens per call).
// They return the tokens Google reports as dead (app uninstalled, site data cleared) so the
// caller can forget them; the HTTP status is 200 even when individual tokens fail.
func (c *Client) Subscribe(topic string, tokens []string) ([]string, error) {
	return c.topicBatch("batchAdd", topic, tokens)
}

func (c *Client) Unsubscribe(topic string, tokens []string) ([]string, error) {
	return c.topicBatch("batchRemove", topic, tokens)
}

func (c *Client) topicBatch(op, topic string, tokens []string) ([]string, error) {
	if c == nil || len(tokens) == 0 {
		return nil, nil
	}
	body, err := c.post("https://iid.googleapis.com/iid/v1:"+op, map[string]any{
		"to": "/topics/" + topic, "registration_tokens": tokens,
	}, true)
	if err != nil {
		return nil, err
	}
	var res struct {
		Results []struct {
			Error string `json:"error"`
		} `json:"results"`
	}
	_ = json.Unmarshal(body, &res)
	var dead []string
	for i, r := range res.Results {
		if i < len(tokens) && (r.Error == "NOT_FOUND" || r.Error == "INVALID_ARGUMENT") {
			dead = append(dead, tokens[i])
		}
	}
	return dead, nil
}
