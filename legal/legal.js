// The print button appears where printing works. Everything else these pages do is in blog/page.js.
const print = document.querySelector('.pr'); if (window.print) { print.hidden = false; print.addEventListener('click', () => window.print()); }
