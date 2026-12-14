<?php
// Customers only. GET -> {orders: [...]} the signed-in customer's own orders, newest first,
// each with its treatments (items). New bookings are made through php/checkout.php.
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require __DIR__ . '/lib/booking_rules.php';

$me = current_user($conn);
if ($me === null) {
    send_json(401, ['error' => 'Please log in again.']);
}
if ($me['role'] !== 'customer') {
    send_json(403, ['error' => 'Only customers have bookings.']);
}
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    header('Allow: GET');
    send_json(405, ['error' => 'Use GET.']);
}
$id = $me['id'];
send_json(200, ['orders' => fetch_orders($conn, 'o.customer_id = ?', 'i', [$id])]);
