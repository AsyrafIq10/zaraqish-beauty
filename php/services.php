<?php
// GET -> the treatment menu {groups, services} from MySQL. Public: every page shows the menu.
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require __DIR__ . '/lib/booking_rules.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    header('Allow: GET');
    send_json(405, ['error' => 'Use GET.']);
}
send_json(200, catalog($conn));
