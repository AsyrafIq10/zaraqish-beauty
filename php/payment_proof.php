<?php
// GET ?ref=ZQ-XXXXXX -> the DuitNow payment proof image the customer uploaded for that order.
// Only the admin, or the customer who placed the order, may see it. The files themselves sit in
// uploads/proofs/, which the browser cannot open directly (.htaccess), so this is the only way in.
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require __DIR__ . '/lib/booking_rules.php';

$me = current_user($conn);
if ($me === null) {
    send_json(401, ['error' => 'Please log in again.']);
}
$ref = is_string($_GET['ref'] ?? null) ? $_GET['ref'] : '';
$row = $ref === '' ? null : order_row($conn, $ref);
if ($row === null) {
    send_json(404, ['error' => 'Payment proof not found.']);
}
if ($me['role'] !== 'admin' && (int) $row['customer_id'] !== $me['id']) {
    send_json(403, ['error' => 'You can only see payment proofs for your own bookings.']);
}
$path = proof_path($row['proof_path']);
if ($path === null || !is_file($path)) {
    send_json(404, ['error' => 'Payment proof not found.']);
}
header('Content-Type: ' . (str_ends_with($path, '.png') ? 'image/png' : 'image/jpeg'));
header('Content-Length: ' . filesize($path));
header('Content-Disposition: inline; filename="payment-proof-' . $row['reference'] . '"');
readfile($path);
