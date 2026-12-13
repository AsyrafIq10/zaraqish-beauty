<?php
// POST {event, email, name, ref, service, date, time, status, reason} -> sends booking email notification.
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require __DIR__ . '/lib/mailer.php';

$me = current_user($conn);
if ($me === null) {
    send_json(401, ['error' => 'Please log in again.']);
}

$in      = read_json_post();
$str     = fn(string $k): string => is_string($in[$k] ?? null) ? trim($in[$k]) : '';
$event   = $str('event'); // 'submitted' | 'confirmed' | 'declined'
$email   = $str('email');
$name    = $str('name');
$ref     = $str('ref');
$service = $str('service');
$date    = $str('date');
$time    = $str('time');
$reason  = $str('reason');

// Customers can only trigger the "Booking Received" email for themselves.
// Confirmed / Declined emails may only be sent by the admin.
if ($me['role'] !== 'admin' && $event !== 'submitted') {
    send_json(403, ['error' => 'Only the admin can send booking updates.']);
}

// Customers may only trigger notifications for their own account email
if ($me['role'] !== 'admin' && strtolower($email) !== strtolower($me['email'])) {
    send_json(403, ['error' => 'You can only send notifications for your own booking.']);
}
if ($email === '' || filter_var($email, FILTER_VALIDATE_EMAIL) === false || $ref === '') {
    send_json(422, ['error' => 'Missing recipient email or booking reference.']);
}

if ($event === 'confirmed') {
    $subject = "Booking Confirmed ({$ref}) - Zaraqish Beauty Spa";
    $body = "Hi {$name},\n\n"
        . "Good news! Your appointment at Zaraqish Beauty Spa has been CONFIRMED.\n\n"
        . "Reference: {$ref}\n"
        . "Treatment: {$service}\n"
        . "Date & Time: {$date} at {$time}\n\n"
        . "Please arrive 10 minutes before your scheduled slot.\n"
        . "Address: Sublot 12, 2nd Floor, Petronas Jalan Matang, Petra Jaya, 93050 Kuching, Sarawak\n\n"
        . "See you soon,\nZaraqish Beauty Spa Team";
} elseif ($event === 'declined') {
    $subject = "Booking Update ({$ref}) - Zaraqish Beauty Spa";
    $body = "Hi {$name},\n\n"
        . "We regret to inform you that your booking ({$ref}) for {$service} on {$date} at {$time} was DECLINED.\n"
        . ($reason !== '' ? "Reason: {$reason}\n" : '')
        . "\nIf you already paid a deposit, our team will process your refund shortly or assist you with rescheduling via WhatsApp (016-882 2238).\n\n"
        . "Regards,\nZaraqish Beauty Spa Team";
} else {
    $subject = "Booking Received ({$ref}) - Zaraqish Beauty Spa";
    $body = "Hi {$name},\n\n"
        . "We have received your appointment request and deposit receipt.\n\n"
        . "Reference: {$ref}\n"
        . "Treatment: {$service}\n"
        . "Date & Time: {$date} at {$time}\n"
        . "Status: Pending verification\n\n"
        . "You will receive another update once our admin confirms your slot.\n\n"
        . "Thank you,\nZaraqish Beauty Spa Team";
}

$res = send_notification_email($email, $name, $subject, $body);
send_json(200, ['ok' => true, 'sent' => $res['sent'], 'mode' => $res['mode']]);
