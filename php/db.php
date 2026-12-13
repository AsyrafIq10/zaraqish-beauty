<?php
// Database configuration:
// - Local XAMPP defaults: host="localhost", user="root", pass="", dbname="zaraqish_db"
// - Live web hosting (InfinityFree / ByetHost / TinkerHost): replace with your MySQL Hostname,
//   MySQL Username, MySQL Password, and Database Name from your hosting control panel.
mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);
try {
    $conn = new mysqli("localhost", "root", "", "zaraqish_db");
    $conn->set_charset("utf8mb4");
} catch (mysqli_sql_exception $e) {
    error_log($e->getMessage());
    http_response_code(503);
    die("Database connection failed.");
}
