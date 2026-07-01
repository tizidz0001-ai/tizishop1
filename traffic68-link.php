<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

function respond(int $status, array $payload): never {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function isHttpUrl(string $value): bool {
    $parts = parse_url($value);
    return is_array($parts)
        && isset($parts['scheme'], $parts['host'])
        && in_array(strtolower((string)$parts['scheme']), ['http', 'https'], true);
}

function isAllowedTraffic68Endpoint(string $value): bool {
    if (!isHttpUrl($value)) return false;
    $parts = parse_url($value);
    $host = strtolower((string)($parts['host'] ?? ''));
    $path = rtrim((string)($parts['path'] ?? ''), '/');
    return $host === 'traffic68.com' && $path === '/api/quicklink/st';
}

function normalizeTraffic68ShortUrl(string $candidate): string {
    $candidate = html_entity_decode(trim($candidate), ENT_QUOTES | ENT_HTML5, 'UTF-8');
    if ($candidate === '') return '';

    if (str_starts_with($candidate, '/')) {
        $candidate = 'https://traffic68.com' . $candidate;
    }

    $parts = parse_url($candidate);
    if (!is_array($parts)) return '';
    $scheme = strtolower((string)($parts['scheme'] ?? ''));
    $host = strtolower((string)($parts['host'] ?? ''));
    $path = (string)($parts['path'] ?? '');

    if ($scheme !== 'https') return '';
    if ($host !== 'traffic68.com' && !str_ends_with($host, '.traffic68.com')) return '';
    if (!preg_match('~^/vuot-link/[^/?#]+~', $path)) return '';

    return $candidate;
}

function findShortUrlInValue(mixed $value): string {
    if (is_string($value)) {
        $normalized = normalizeTraffic68ShortUrl($value);
        if ($normalized !== '') return $normalized;

        if (preg_match('~https:\\/\\/(?:[a-z0-9-]+\\.)?traffic68\\.com\\/vuot-link\\/[^\\s"\'<>\\]+~i', $value, $m)) {
            $decoded = str_replace('\\/', '/', $m[0]);
            $normalized = normalizeTraffic68ShortUrl($decoded);
            if ($normalized !== '') return $normalized;
        }
    }

    if (is_array($value)) {
        $priorityKeys = ['shortUrl', 'short_url', 'shortlink', 'short_link', 'url', 'link', 'location', 'redirect'];
        foreach ($priorityKeys as $key) {
            if (array_key_exists($key, $value)) {
                $found = findShortUrlInValue($value[$key]);
                if ($found !== '') return $found;
            }
        }
        foreach ($value as $item) {
            $found = findShortUrlInValue($item);
            if ($found !== '') return $found;
        }
    }

    return '';
}

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(405, ['ok' => false, 'error' => 'Chỉ chấp nhận phương thức POST.']);
}
if (!extension_loaded('curl')) {
    respond(500, ['ok' => false, 'error' => 'Hosting chưa bật PHP cURL.']);
}

$raw = file_get_contents('php://input');
$data = json_decode($raw ?: '', true);
if (!is_array($data)) {
    respond(400, ['ok' => false, 'error' => 'Dữ liệu JSON không hợp lệ.']);
}

$endpoint = trim((string)($data['endpoint'] ?? ''));
$apiKey = trim((string)($data['apiKey'] ?? ''));
$destination = trim((string)($data['destination'] ?? ''));

if (!isAllowedTraffic68Endpoint($endpoint)) {
    respond(400, ['ok' => false, 'error' => 'Endpoint chỉ được phép là https://traffic68.com/api/quicklink/st']);
}
if ($apiKey === '' || strlen($apiKey) > 240) {
    respond(400, ['ok' => false, 'error' => 'API key không hợp lệ.']);
}
if (!isHttpUrl($destination)) {
    respond(400, ['ok' => false, 'error' => 'Web đích CAPTCHA phải là URL http/https công khai.']);
}

$query = http_build_query([
    'api' => $apiKey,
    'url' => $destination,
], '', '&', PHP_QUERY_RFC3986);
$apiUrl = $endpoint . (str_contains($endpoint, '?') ? '&' : '?') . $query;

$headers = [];
$ch = curl_init($apiUrl);
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_FOLLOWLOCATION => false,
    CURLOPT_CONNECTTIMEOUT => 12,
    CURLOPT_TIMEOUT => 25,
    CURLOPT_USERAGENT => 'Mozilla/5.0 (compatible; Traffic68LinkResolver/1.0)',
    CURLOPT_HTTPHEADER => [
        'Accept: application/json,text/html;q=0.9,*/*;q=0.8',
        'Cache-Control: no-cache',
    ],
    CURLOPT_HEADERFUNCTION => static function ($curl, string $headerLine) use (&$headers): int {
        $length = strlen($headerLine);
        $parts = explode(':', $headerLine, 2);
        if (count($parts) === 2) {
            $name = strtolower(trim($parts[0]));
            $value = trim($parts[1]);
            $headers[$name][] = $value;
        }
        return $length;
    },
]);

$body = curl_exec($ch);
$curlError = curl_error($ch);
$status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
$effectiveUrl = (string)curl_getinfo($ch, CURLINFO_EFFECTIVE_URL);
curl_close($ch);

if ($body === false) {
    respond(502, ['ok' => false, 'error' => 'Không gọi được Traffic68: ' . ($curlError ?: 'lỗi cURL')]);
}

$candidates = [];
foreach ($headers['location'] ?? [] as $location) {
    $candidates[] = $location;
}
$candidates[] = $effectiveUrl;

foreach ($candidates as $candidate) {
    $shortUrl = normalizeTraffic68ShortUrl((string)$candidate);
    if ($shortUrl !== '') {
        respond(200, ['ok' => true, 'shortUrl' => $shortUrl]);
    }
}

$decoded = json_decode((string)$body, true);
if (is_array($decoded)) {
    $shortUrl = findShortUrlInValue($decoded);
    if ($shortUrl !== '') {
        respond(200, ['ok' => true, 'shortUrl' => $shortUrl]);
    }
}

$shortUrl = findShortUrlInValue((string)$body);
if ($shortUrl !== '') {
    respond(200, ['ok' => true, 'shortUrl' => $shortUrl]);
}

$errorMessage = 'Traffic68 chưa trả về link /vuot-link/. Hãy kiểm tra API key, web đích HTTPS và tài khoản Traffic68.';
if ($status >= 400) {
    $errorMessage .= ' HTTP ' . $status . '.';
}
respond(502, ['ok' => false, 'error' => $errorMessage]);
