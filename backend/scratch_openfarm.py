import urllib.request
import urllib.parse
import json

def test_url(url):
    print(f"\n--- Testing URL: {url} ---")
    try:
        req = urllib.request.Request(
            url, 
            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}
        )
        with urllib.request.urlopen(req, timeout=10) as response:
            content_type = response.headers.get('Content-Type', '')
            print(f"Status Code: {response.status}")
            print(f"Content-Type: {content_type}")
            body = response.read().decode('utf-8')
            print(f"First 200 chars of body:\n{body[:200]}")
            # Try to parse JSON
            data = json.loads(body)
            print("🟢 JSON successfully parsed!")
    except Exception as e:
        print(f"🔴 Error: {e}")

test_url("https://openfarm.cc/api/v1/crops?filter=marul")
test_url("https://openfarm.cc/api/v1/crops/?filter=marul")
