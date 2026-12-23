// Everything the admin panel asks for, in one place. Nothing here is connected yet: each function below says what it is given and
// what the page expects back, and the backend fills them in. The page needs no other change.
//
// When something goes wrong, throw { status, message }. The message is shown as it is, so write it for a person. A 403 from me()
// shows "This page is for admins". Who may do what is decided by the server, never here: anyone can open this file.
const AdminData = (() => {
  const later = () => Promise.reject(Object.assign(new Error("The admin panel isn't connected to the backend yet."), { code: 'not_connected' }));
  return {
    // -> { id, username, picture }   the admin who is looking
    me: later,
    // -> [{ id, username, email, picture, two_step: true, last_active_at }]
    admins: later,
    // (username) -> the new admin, as above
    add: later,
    // (id)
    remove: later,
    // -> { total, ungrouped, countries: [{ code: 'us', name: 'United States', stock, cities: [{ name, stock }] }] }
    //    total counts every account ready to sell. ungrouped is how many of those have no region yet. Send a country with none
    //    in stock too, so the panel can show that it has run out.
    stock: later,
    // (accounts, progress) -> { added, already }   already is how many were in stock before, and so were left out
    //    accounts: the objects from a JSON file as they came, or { cookie } for each line of a TXT file
    //    progress: call it with 0 to 1 as the upload goes
    upload: later
  };
})();
