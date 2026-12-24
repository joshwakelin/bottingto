// Everything the admin panel asks for, in one place. Nothing here is connected yet: each function below says what it is given and
// what the page expects back, and the backend fills them in. The page needs no other change.
//
// When something goes wrong, throw { status, message }. The message is shown as it is, so write it for a person. A 403 from me()
// shows "This page is for admins". Who may do what is decided by the server, never here: anyone can open this file.
//
// A platform is 'roblox', 'discord' or 'instagram'. Money is in whole cents, times are ISO.
const AdminData = (() => {
  const later = () => Promise.reject(Object.assign(new Error("The admin panel isn't connected to the backend yet."), { code: 'not_connected' }));
  return {
    // -> { id, username, picture }   the admin who is looking
    me: later,

    // ---- upload
    // -> { roblox: Stock, discord: Stock, instagram: Stock }
    //    Stock: { total, ungrouped, countries: [{ code: 'us', name: 'United States', stock, cities: [{ name, stock }] }] }
    //    total counts every account ready to sell. ungrouped is how many of those have no region yet. Send a country with none
    //    in stock too, so the panel can show that it has run out.
    stock: later,
    // (platform, accounts, progress) -> { added, already }   already is how many were in stock before, and so were left out
    //    accounts: the objects from a JSON file as they came, or one for each line of a TXT file: { cookie } for Roblox and
    //    Instagram, { token } for Discord
    //    progress: call it with 0 to 1 as the upload goes
    upload: later,

    // ---- users
    // ({ q, sort, page }) -> { total, page, per_page, users: [User] }   q matches usernames and emails; sort is 'newest', 'active' or 'spent'
    //    User: { id, username, email, picture, admin, balance_cents, spent_cents, orders, created_at, last_active_at,
    //            logins: ['Email', 'Discord'], two_step, suspended: null or { at, by, note } }
    users: later,
    // (id) -> User
    user: later,
    // (id, page) -> { total, page, per_page, orders: [{ id, platform, title, location, status, total_cents, created_at }] }
    //    the same titles, places and status words as the customer sees. Never send the accounts they bought: those are theirs alone.
    orders: later,
    // (id, page) -> { total, page, per_page, changes: [{ id, title, note, cents, created_at }] }   everything that moved the balance, newest first
    changes: later,
    // (id, cents, note) -> User   cents is negative to take away. Keep it as its own change, with who did it, never by writing over the balance
    balance: later,
    // (id, note) -> User   logs them out everywhere and stops new logins and orders. Refuse it for an admin
    suspend: later,
    // (id) -> User
    restore: later,

    // ---- admins
    // -> [{ id, username, email, picture, two_step: true, last_active_at }]
    admins: later,
    // (username) -> the new admin, as above
    add: later,
    // (id)
    remove: later
  };
})();
