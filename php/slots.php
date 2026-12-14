<?php
// GET ?date=YYYY-MM-DD -> {busy: [{start, minutes, qty}]} the places already taken that day.
// Public, so visitors can fill a cart before they register. No names or details: only enough for
// the booking page to grey out full time slots. The server checks again at checkout.
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require __DIR__ . '/lib/booking_rules.php';

$date = is_string($_GET['date'] ?? null) ? $_GET['date'] : '';
if (!valid_date($date)) {
    send_json(422, ['error' => 'Choose a valid date.']);
}
send_json(200, ['date' => $date, 'busy' => busy_on($conn, $date)]);
