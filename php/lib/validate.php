<?php
// Registration rules (marking rubric). js/auth.js validateRegistration() applies the same rules
// with the same messages; change both together. Each function returns an error message or null.
declare(strict_types=1);

// Same as digits() in js/data.js: keep digits only, turn a leading 60 into 0.
function phone_digits(string $phone): string
{
    return preg_replace('/^60/', '0', preg_replace('/\D/', '', $phone));
}

function clean_name(string $name): string
{
    return preg_replace('/ +/', ' ', trim($name));
}

function name_error(string $name): ?string
{
    if ($name === '') return 'Enter your full name.';
    if (!preg_match('/^[A-Za-z ]+$/', $name)) return 'Full name can only contain letters and spaces.';
    if (strlen($name) < 2 || strlen($name) > 100) return 'Full name must be 2 to 100 characters.';
    return null;
}

function email_error(string $email): ?string
{
    if ($email === '') return 'Enter your email address.';
    if (strlen($email) > 150 || filter_var($email, FILTER_VALIDATE_EMAIL) === false) return 'Check the email address.';
    return null;
}

function password_error(string $pass): ?string
{
    if (preg_match('/\s/', $pass)) return 'Password cannot contain spaces.';
    if (mb_strlen($pass) < 6 || mb_strlen($pass) > 8) return 'Password must be 6 to 8 characters.';
    if (!preg_match('/[A-Z]/', $pass)) return 'Password needs at least 1 uppercase letter.';
    if (!preg_match('/\d/', $pass)) return 'Password needs at least 1 number.';
    if (!preg_match('/[^A-Za-z0-9]/', $pass)) return 'Password needs at least 1 special character, such as ! @ # $.';
    return null;
}

function phone_error(string $phone): ?string
{
    if (!preg_match('/^[\d\s+-]+$/', $phone) || !preg_match('/^01\d{8,9}$/', phone_digits($phone))) {
        return 'Enter a Malaysian mobile number, such as 012-345 6789.';
    }
    return null;
}

// Checks a registration request. Returns [error or null, cleaned fields].
function validate_registration(array $in): array
{
    $str = fn(string $k): string => is_string($in[$k] ?? null) ? $in[$k] : '';
    $d = [
        'name'     => clean_name($str('name')),
        'email'    => strtolower(trim($str('email'))),
        'phone'    => trim($str('phone')),
        'notes'    => trim($str('notes')),
        'password' => $str('password'),
    ];
    $error = name_error($d['name'])
        ?? email_error($d['email'])
        ?? phone_error($d['phone'])
        ?? (mb_strlen($d['notes']) > 300 ? 'Notes can be at most 300 characters.' : null)
        ?? password_error($d['password'])
        ?? (($in['agree'] ?? false) === true ? null : 'Tick the box to continue.');
    $d['phone'] = phone_digits($d['phone']);
    return [$error, $d];
}
