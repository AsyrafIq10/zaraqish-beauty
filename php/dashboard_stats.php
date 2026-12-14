<?php
// GET -> returns dynamic database metrics (services per category, average prices, user roles, DB appointments)
// for the Admin Dashboard Chart.js visualizations (Rubric LU5 & 6).
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';

$me = current_user($conn);
if ($me === null) {
    send_json(401, ['error' => 'Please log in again.']);
}
if ($me['role'] !== 'admin') {
    send_json(403, ['error' => 'Only the admin can view dashboard analytics.']);
}
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    header('Allow: GET');
    send_json(405, ['error' => 'Use GET.']);
}

$categories = [];
$resCat = $conn->query(
    'SELECT c.name AS category,
            COUNT(s.id) AS service_count,
            COALESCE(ROUND(AVG(IF(s.promo_on = 1 AND s.promo_price IS NOT NULL, s.promo_price, s.normal_price)), 2), 0) AS avg_price
     FROM categories c
     LEFT JOIN services s ON s.category_id = c.id AND s.is_available = 1
     GROUP BY c.id, c.name
     ORDER BY c.sort_order, c.id'
);
while ($row = $resCat->fetch_assoc()) {
    $categories[] = [
        'category'      => $row['category'],
        'service_count' => (int) $row['service_count'],
        'avg_price'     => (float) $row['avg_price'],
    ];
}

$users = ['customer' => 0, 'admin' => 0];
$resUsers = $conn->query('SELECT role, COUNT(*) AS total FROM users GROUP BY role');
while ($row = $resUsers->fetch_assoc()) {
    $users[$row['role']] = (int) $row['total'];
}

$appointments = ['pending' => 0, 'confirmed' => 0, 'declined' => 0, 'cancelled' => 0, 'completed' => 0];
$resAppt = $conn->query('SELECT status, COUNT(*) AS total FROM orders GROUP BY status');
while ($row = $resAppt->fetch_assoc()) {
    $appointments[$row['status']] = (int) $row['total'];
}

send_json(200, [
    'categories'   => $categories,
    'users'        => $users,
    'appointments' => $appointments,
]);
