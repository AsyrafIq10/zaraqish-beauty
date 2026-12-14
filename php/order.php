<?php
// GET ?ref=ZQ-XXXXXX -> {order} one order with its treatments and payment, for the receipt page.
// Only the admin, or the customer who placed the order, may see it.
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
    send_json(404, ['error' => 'Receipt not found.']);
}
if ($me['role'] !== 'admin' && (int) $row['customer_id'] !== $me['id']) {
    send_json(403, ['error' => 'You can only see receipts for your own bookings.']);
}
send_json(200, ['order' => fetch_order($conn, $ref)]);
