<?php
// Shared setup for the JSON endpoints in php/: session, database, JSON replies, CSRF.
// Included by fixed paths only (__DIR__), never from user input.
declare(strict_types=1);

require __DIR__ . '/../db.php'; // provides $conn

// Inactivity limits in seconds (SRS NFR-09): staff 15 minutes, customers 30 minutes.
const SESSION_IDLE = ['admin' => 15 * 60, 'customer' => 30 * 60];

$https = !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off';
ini_set('session.use_strict_mode', '1');
ini_set('session.use_only_cookies', '1');
session_name('ZQSESSID');
session_set_cookie_params([
    'lifetime' => 0,
    'path'     => '/',
    'secure'   => $https,
    'httponly' => true,
    'samesite' => 'Lax',
]);
session_start();

header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

function send_json(int $status, array $data): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function csrf_token(): string
{
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf'];
}

// For POST endpoints: requires a JSON body and the CSRF token in the X-CSRF-Token header.
// Returns the decoded body.
function read_json_post(): array
{
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
        header('Allow: POST');
        send_json(405, ['error' => 'Use POST.']);
    }
    if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) {
        send_json(415, ['error' => 'Send JSON.']);
    }
    $sent = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (empty($_SESSION['csrf']) || !is_string($sent) || !hash_equals($_SESSION['csrf'], $sent)) {
        send_json(403, ['error' => 'Your page was open too long. Please try again.', 'code' => 'csrf']);
    }
    $data = json_decode(file_get_contents('php://input') ?: '', true);
    if (!is_array($data)) {
        send_json(400, ['error' => 'The request could not be read.']);
    }
    return $data;
}

// The fields the browser may see. Never includes the password hash.
function user_public(array $row): array
{
    return [
        'id'    => (int) $row['id'],
        'name'  => $row['full_name'],
        'email' => $row['email'],
        'phone' => $row['phone'] ?? '',
        'notes' => $row['notes'] ?? '',
        'role'  => $row['role'],
    ];
}

// Starts a logged-in session with a new session ID and a new CSRF token.
function start_user_session(int $id, string $role): string
{
    session_regenerate_id(true);
    $_SESSION = ['user_id' => $id, 'role' => $role, 'last_seen' => time()];
    return csrf_token();
}

function end_session(): void
{
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $p = session_get_cookie_params();
        setcookie(session_name(), '', [
            'expires' => time() - 3600, 'path' => $p['path'], 'domain' => $p['domain'],
            'secure' => $p['secure'], 'httponly' => $p['httponly'], 'samesite' => $p['samesite'],
        ]);
    }
    session_destroy();
}

$SESSION_EXPIRED = false;

// The signed-in user as user_public(), or null. Ends the session after too long idle.
function current_user(mysqli $conn): ?array
{
    global $SESSION_EXPIRED;
    if (empty($_SESSION['user_id'])) {
        return null;
    }
    $idle = SESSION_IDLE[$_SESSION['role'] ?? 'customer'] ?? SESSION_IDLE['customer'];
    if (time() - (int) ($_SESSION['last_seen'] ?? 0) > $idle) {
        $SESSION_EXPIRED = true;
        session_regenerate_id(true);
        $_SESSION = [];
        return null;
    }
    $stmt = $conn->prepare('SELECT id, full_name, email, phone, notes, role FROM users WHERE id = ?');
    $id = (int) $_SESSION['user_id'];
    $stmt->bind_param('i', $id);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    if (!$row) { // account was deleted
        session_regenerate_id(true);
        $_SESSION = [];
        return null;
    }
    $_SESSION['role'] = $row['role'];
    $_SESSION['last_seen'] = time();
    return user_public($row);
}
