// Every email the accounts API sends, as plain text. A sender is any function ({ to, subject, text, headers }) => Promise.
// `headers` is there on emails to the blog's readers only, and has to be sent with them: it is their unsubscribe button.
// In development the sender below prints them. A real site gives accounts({ mail }) its own.

// Prints the email instead of sending it. It shows codes, so accounts() refuses it on a real site.
export const consoleMail = (print = console.log) => async ({ to, subject, text }) => { print(`\n--- email to ${to}\n    ${subject}\n\n${text.split('\n').map((l) => '    ' + l).join('\n')}\n---`); };

const FOOT = '\n\nalts.sc';
const NOT_YOU = "If this wasn't you, change your password now and check where you're logged in: ";
const day = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export function letters(origin) {
  const at = (p) => origin + p, mine = at('/settings/#security'), m = (subject, text) => ({ subject, text: text + FOOT }), less = `\n\nChoose which emails you get: ${at('/settings/#emails')}`;
  // a title or a summary is somebody's own words: kept to one line
  const flat = (v) => String(v || '').replace(/\s+/g, ' ').trim();
  return {
    // ---- the blog's readers, who may have no account
    readerConfirm: ({ link }) => m('Confirm that you want our new posts', `You asked for new posts from the alts.sc blog by email.\n\nTo start, open this link:\n${link}\n\nIt works for three days. If you didn't ask for this, ignore this email: we won't write again.`),
    readerAlready: ({ stop }) => m('You already get our new posts', `Someone asked for new posts from the alts.sc blog to be sent here. They already are, so nothing has changed.\n\nTo stop them:\n${stop}`),
    newPost: ({ title, description, url, stop }) => ({ subject: flat(title), text: `${flat(title)}\n${description ? `\n${flat(description)}\n` : ''}\nRead it:\n${url}${FOOT}\n\nYou get this because you asked for new posts at alts.sc/blog. To stop:\n${stop}` }),
    signup: ({ code, token }) => m(`${code} is your alts.sc code`, `Your code is ${code}\n\nEnter it on the sign-up page, or open this link:\n${at('/signup/?token=' + token)}\n\nThe code works for 10 minutes and the link for 15, once. If you didn't ask for this, ignore this email: nothing has been made.`),
    // asked to sign up with an address that already has an account
    login: ({ code, token }) => m(`${code} is your alts.sc code`, `You already have an alts.sc account with this email address, so there's no need to sign up again.\n\nTo log in, enter this code: ${code}\n\nOr open this link:\n${at('/signup/?token=' + token)}\n\nThe code works for 10 minutes and the link for 15, once. If you didn't ask for this, ignore this email.`),
    reset: ({ code, token }) => m(`${code} is your alts.sc code`, `Your code to reset your password is ${code}\n\nEnter it on the login page, or open this link:\n${at('/login/?token=' + token)}\n\nThe code works for 10 minutes and the link for 15, once. If you didn't ask for this, ignore this email: your password stays as it is.`),
    // asked to reset a password for an address with no account
    nobody: () => m('No alts.sc account for this address', `Someone asked to reset an alts.sc password for this email address, but there is no account with it.\n\nIf that was you, you may have signed up with another address, or with Discord or Google. To make an account: ${at('/signup/')}\n\nIf it wasn't you, ignore this email.`),
    newEmail: ({ code }) => m(`${code} is your alts.sc code`, `Your code to make this your alts.sc email address is ${code}\n\nIt works for 10 minutes. If you didn't ask for this, ignore this email.`),
    // asked to move an account to an address that belongs to another account
    emailTaken: () => m('This address already has an alts.sc account', `Someone tried to use this email address for a second alts.sc account. It already belongs to an account, so nothing was changed.\n\nIf that was you, log in to the account that has this address: ${at('/login/')}`),
    confirm: ({ code }) => m(`${code} is your alts.sc code`, `Your code to confirm it's you is ${code}\n\nIt works for 10 minutes. If you didn't ask for this, someone else may be in your account: log in and check where you're logged in.\n${mine}`),
    newDevice: ({ browser, os, when }) => m('New login to your alts.sc account', `Your account was just logged in to from a browser we haven't seen before: ${browser} on ${os}, ${when}.\n\nIf this was you, there's nothing to do.\n${NOT_YOU}${mine}`),
    emailChangedOld: ({ to }) => m('Your alts.sc email address was changed', `The email address on your alts.sc account was changed to ${to}. Emails will go there from now on.\n\nIf this wasn't you, someone else is in your account. Log in now, change the address back and change your password: ${mine}`),
    emailChangedNew: () => m('This is now your alts.sc email address', `This address is now the one on your alts.sc account.\n\n${NOT_YOU}${mine}`),
    passwordChanged: () => m('Your alts.sc password was changed', `The password on your alts.sc account was just changed, and every other device was logged out.\n\nIf this wasn't you, reset your password now: ${at('/login/')}`),
    passwordAdded: () => m('A password was added to your alts.sc account', `A password was just added to your alts.sc account. You can now log in with your email and that password.\n\n${NOT_YOU}${mine}`),
    connected: ({ name }) => m(`${name} was connected to your alts.sc account`, `${name} can now be used to log in to your alts.sc account.\n\n${NOT_YOU}${mine}`),
    disconnected: ({ name }) => m(`${name} was disconnected from your alts.sc account`, `${name} can no longer be used to log in to your alts.sc account.\n\n${NOT_YOU}${mine}`),
    twoStepOn: () => m('Two-step login is on', `Two-step login was just turned on for your alts.sc account. You'll be asked for a code from your authenticator app each time you log in.\n\n${NOT_YOU}${mine}`),
    twoStepOff: () => m('Two-step login is off', `Two-step login was just turned off for your alts.sc account.\n\n${NOT_YOU}${mine}`),
    recoveryCodes: () => m('New recovery codes were made', `New recovery codes were just made for your alts.sc account. The old ones no longer work.\n\n${NOT_YOU}${mine}`),
    recoveryUsed: ({ left }) => m('A recovery code was used', `A recovery code was just used on your alts.sc account. ${left === 1 ? 'There is 1 left.' : `There are ${left} left.`}\n\n${NOT_YOU}${mine}`),
    // the password was right and the code from the app was not: someone may know the password
    twoStepMissed: () => m('Someone has your alts.sc password', `Someone just got past the first step of logging in to your alts.sc account, then got the code from your authenticator app wrong several times. Two-step login kept them out.\n\nIf this wasn't you, change your password now: ${mine}`),
    deletion: ({ on }) => m('Your alts.sc account will be deleted', `You asked us to delete your alts.sc account. It will be deleted on ${day(on)}.\n\nTo keep it, log in before then and choose Keep my account: ${at('/settings/')}\n\nIf this wasn't you, log in now, keep the account and change your password.`),
    deletionCancelled: () => m("Your alts.sc account won't be deleted", `Your alts.sc account is no longer set to be deleted.\n\nIf you didn't do this, someone else is in your account. Log in, log out every other device and change your password: ${mine}`),
    // orders. No login is ever in an email
    delivered: ({ id, title, place, total }) => m(`Your ${title} are ready`, `${title} (${place}) were delivered to your alts.sc account.\n\nTotal: ${total}, from your balance\nOrder: ${id}\n\nSee them and download the cookies:\n${at('/panel/#order/' + id)}${less}`),
    filled: ({ id, title, place, total }) => m('Your waitlist order was filled', `The ${title} (${place}) you were waiting for came into stock, and are in your alts.sc account now.\n\nTotal: ${total}, from your balance\nOrder: ${id}\n\nSee them and download the cookies:\n${at('/panel/#order/' + id)}${less}`),
    waitingForFunds: ({ id, title, place, total, has, more, by }) => m('Your waitlist order needs more balance', `The ${title} (${place}) you're waiting for are in stock. They come to ${total}, and your balance is ${has}.\n\nAdd ${more} and we'll fill the order, if they're still there, until ${day(by)} at ${new Date(by).toISOString().slice(11, 16)} UTC:\n${at('/add-funds/')}\n\nOrder: ${id}\nYou haven't been charged.${less}`),
    finished: ({ id, type, title, status, message }) => m(status === 'failed' ? "Your order couldn't be done" : type === 'customize' ? 'Your accounts have been changed' : type === 'presence' ? 'Your server members have been changed' : 'Your order has been sent', `${title}.${message ? ' ' + message : ''}\n\nOrder: ${id}\n\nSee them:\n${at('/panel/#order/' + id)}${less}`),
    // rotating profiles, which are paid for each month
    renewed: ({ id, n, total, next }) => m('Your rotating profiles were renewed', `${n} will keep changing for another month.\n\nTotal: ${total}, from your balance\nNext payment: ${day(next)}\n\nTo see them, or to stop:\n${at('/panel/#order/' + id)}${less}`),
    rotationWaits: ({ n, total, has, by }) => m('Your rotating profiles are paused', `Another month for ${n} comes to ${total}, and your balance is ${has}. Their pictures and names stay as they are for now.\n\nAdd funds by ${day(by)} and they go on by themselves:\n${at('/add-funds/')}\n\nAfter that, rotation turns off. You haven't been charged, and the accounts stay yours.${less}`),
    rotationOver: ({ n }) => m('Your rotating profiles have stopped', `Rotation was turned off for ${n}, because there wasn't enough on your balance for another month. You weren't charged, and the accounts are still yours, as they are now.\n\nTo turn it on again, choose them under My accounts:\n${at('/panel/#accounts')}${less}`),
    // server members that are kept signed in
    membersRenewed: ({ id, who, total, next }) => m('Your server members were renewed', `${who} stay signed in for another month.\n\nTotal: ${total}, from your balance\nNext payment: ${day(next)}\n\nTo see them, or to stop:\n${at('/panel/#discord/order/' + id)}${less}`),
    membersWait: ({ who, total, has, by }) => m('Your server members need more balance', `Another month for ${who} comes to ${total}, and your balance is ${has}.\n\nAdd funds by ${day(by)} and nothing changes:\n${at('/add-funds/')}\n\nAfter that they go offline. They stay in your server, and you won't be charged.${less}`),
    membersOver: ({ who }) => m('Your server members are offline', `${who} went offline, because there wasn't enough on your balance for another month. They are still in your server, and you weren't charged.\n\nTo bring them back, use the presence manager:\n${at('/panel/#discord/presence')}${less}`),
    ranOut: ({ id, title, place, why }) => m('Your waitlist order was cancelled', `Your order for ${title} (${place}) was cancelled. ${why}\n\nOrder: ${id}\n\nTo order again:\n${at('/panel/#buy')}${less}`),
    // always sent
    receipt: ({ id, added, way, balance }) => m(`${added} added to your alts.sc balance`, `We've received your payment.\n\nAdded: ${added}\nPaid with: ${way}\nYour balance now: ${balance}\nReceipt number: ${id}\n\nDownload the receipt:\n${at('/add-funds/')}`),
    lowBalance: ({ has, low }) => m('Your alts.sc balance is low', `Your balance is ${has}, which is below the ${low} you asked us to tell you about.\n\nAdd funds:\n${at('/add-funds/')}${less}`),
    usernameChanged: ({ from, to }) => m('Your alts.sc username was changed', `The username on your alts.sc account was changed from ${from} to ${to}. Your old name is kept for you for 30 days, and you can change back to it at any time until then.\n\nIf this wasn't you, someone else is in your account. Log in, change the name back, log out every other device and change your password: ${mine}`),
  };
}
