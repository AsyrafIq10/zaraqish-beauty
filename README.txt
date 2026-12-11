ZARAQISH PROTOTYPE (HTML, CSS, JavaScript)

Run: copy this "zaraqish-beauty" folder into C:\xampp\htdocs\, start Apache,
open http://localhost/zaraqish-beauty/   (double-clicking index.html may also work)

!! THE LOGIN IS NOT SECURE - LOCAL PROTOTYPE ONLY !!
- Accounts and passwords are stored as plain text in this browser's localStorage.
- Passwords are checked by JavaScript in the browser. Anyone using the browser can read
  them, change them or skip the login with the developer tools.
- Do not use real passwords, real customer data or real payments.
- Before going live, replace it with server-side login (PHP sessions, passwords stored with
  password_hash, HTTPS) and keep bookings in MySQL.

Demo accounts (one login page for both: login.html)
- Admin:    username Admin,  password Admin123  -> admin area (admin.html)
- Customer: username Asyraf, password Asyraf10  (shown as "Iqbal") -> Home page
Usernames are not case-sensitive. Passwords are.
Password changes are saved in this browser. To restore the demo passwords, clear the site data.

Pages
- index.html, services.html     open to everyone
- login.html                    login for customers and admin
- register.html                 new customers create an account (username, display name, phone,
                                optional email and notes, password); they are logged in straight away
- booking.html, check.html      customers only; logged-out visitors go to login first and come back
- profile.html                  customer details (name, phone, email, notes) and password change
                                (open it from the profile icon and name at the top right, which also has Logout)
- admin.html                    admin only, with its own sidebar:
                                Dashboard, Users, Bookings, Services, Reports
                                Users lists every account, with Edit (details and new password) and Delete.
                                The admin cannot delete the account they are signed in with. Deleting a user
                                keeps their bookings; they show as "(deleted)" in Bookings.

Try it
1. Open Services, pick a service and press Book. Log in as Asyraf (or create an account);
   you return to the booking with that service selected. Name, phone and email come from the
   account, so the customer only adds optional notes. A phone number is needed to book; Asyraf
   has none at first, so add one under Profile.
2. Finish the booking (sample receipt image needed).
3. Log out, log in as Admin, confirm or decline it under Bookings.
4. Log back in as Asyraf and check My Booking for the status and any decline reason.
   After login customers land on the Home page.
5. Admin > Reports: search, filter by appointment dates and status, print / save as PDF,
   or download CSV. Exports leave out customer notes and receipts. CSV cells that start with
   = + - @ are prefixed with ' so spreadsheet apps do not run them as formulas.

Report figures (based on the bookings currently shown)
- Confirmed booking value: total price of Confirmed bookings
- Deposits received: deposits of Confirmed and Pending bookings, plus Declined ones whose deposit is
  marked Refund due or Refunded
- Balance to collect: price minus deposit for Confirmed bookings
- Refunds due: Declined bookings still marked Refund due (count and amount)
- Most booked service: Declined bookings are not counted

Not real yet
- Data stays in one browser only. A phone and a PC do not share bookings or accounts.
- No PHP or MySQL yet. Admin changes to services stay in this browser only.
- Bookings made before accounts were added have no account. Admin still sees them, but they do
  not appear under any customer's My Booking.
- New accounts are saved in this browser only.

To confirm with the owner
- Service durations, opening hours, deposit terms, real bank account and QR, shop WhatsApp number
- Who performs injectable treatments, and whether the premises are licensed
- Whether Acne, Scars, Pigmentation or Eyebag/Wrinkle treatments involve injections

Settings are at the top of js/data.js. Login code is in js/auth.js.
To reset demo data: clear this site's data in the browser.
