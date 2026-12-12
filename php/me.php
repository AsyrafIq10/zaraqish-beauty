<?php
// GET -> {user: signed-in user or null, csrf, expired}. The browser's source of truth for who is logged in.
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    header('Allow: GET');
    send_json(405, ['error' => 'Use GET.']);
}
$user = current_user($conn);
send_json(200, ['user' => $user, 'csrf' => csrf_token(), 'expired' => $SESSION_EXPIRED]);
