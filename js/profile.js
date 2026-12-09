// Profile and password forms, used by profile.html (customer) and the admin User Profile tab.
(function () {
  const say = (id, text, ok) => { $(id).textContent = text; $(id).classList.toggle("ok", !!ok); toast(text, ok ? "success" : "error"); };

  function fill() {
    const u = currentUser();
    if (!u) return;
    $("pUser").value = u.username;
    $("pName").value = u.name;
    $("pPhone").value = u.phone || "";
    $("pEmail").value = u.email || "";
    if ($("pNotes")) $("pNotes").value = u.notes || "";
  }

  $("profileForm").onsubmit = e => {
    e.preventDefault();
    const u = currentUser();
    if (!u) return location.reload();
    const name = $("pName").value.trim(), phone = $("pPhone").value.trim(), email = $("pEmail").value.trim();
    if (name.length < 2) return say("profileMsg", "Display name must be at least 2 characters.");
    if (phone && (!/^[\d\s+-]+$/.test(phone) || !/^01\d{8,9}$/.test(digits(phone)))) return say("profileMsg", "Enter a Malaysian mobile number, such as 012-345 6789.");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return say("profileMsg", "Check the email address.");
    const changes = { name, phone: phone ? digits(phone) : "", email };
    if ($("pNotes")) changes.notes = $("pNotes").value.trim();
    if (!updateUser(u.username, changes)) return say("profileMsg", "This browser could not save your details.");
    fill(); renderNav();
    if (window.onProfileSaved) window.onProfileSaved();
    say("profileMsg", "Details saved.", true);
  };

  $("passForm").onsubmit = e => {
    e.preventDefault();
    const u = currentUser();
    if (!u) return location.reload();
    const current = $("pwCurrent").value, next = $("pwNew").value, confirm = $("pwConfirm").value;
    if (current !== u.password) return say("passMsg", "Current password is wrong.");
    if (next.length < 8) return say("passMsg", "New password must be at least 8 characters.");
    if (next !== confirm) return say("passMsg", "New password and confirmation do not match.");
    if (next === current) return say("passMsg", "Choose a password different from the current one.");
    if (!updateUser(u.username, { password: next })) return say("passMsg", "This browser could not save the new password.");
    $("passForm").reset();
    say("passMsg", "Password changed. Use the new password next time you log in.", true);
  };

  fill();
})();
