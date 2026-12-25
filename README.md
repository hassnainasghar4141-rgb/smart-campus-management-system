# Smart Campus Management System — Version 2

A responsive university portal for students, faculty and administrators.

## Stack
- HTML5, CSS3, Vanilla JavaScript
- Node.js + Express REST API
- SQLite database powered by `sql.js` (WebAssembly; no native compilation step)
- Session authentication and bcrypt password hashing

## Run locally
1. Install Node.js 18 or newer.
2. Extract this ZIP and open the folder in VS Code.
3. Open the terminal in this folder.
4. Run `npm install`
5. Run `npm start`
6. Visit `http://localhost:3000`

The SQLite database (`campus.sqlite`) is created automatically on first run and seeded with demo records.

## Demo accounts
All demo passwords are `Campus@123`.

| Role | Email |
|---|---|
| Administrator | admin@campus.edu |
| Student | student@campus.edu |
| Faculty / Teacher | faculty@campus.edu |

## Account roles and permissions
- Sign-in has separate Student, Faculty and Administrator portal selection.
- Public registration supports Student and Faculty only.
- Admin self-registration is deliberately disabled.
- Administrators can create and remove Student and Faculty accounts from Account management.
- Admin accounts are protected from removal through the user-management screen.
- Faculty can publish campus announcements.
- Students can enroll in courses and submit assignment text or a project URL.

## Included modules
- Separate Student, Faculty and Admin workspaces (role-aware navigation and permissions)
- Student/faculty registration and login
- Course catalogue and student enrollment
- Attendance overview
- Assignment list and submission
- Grades and results
- Campus announcements
- Admin account directory with add/remove controls
- Responsive mobile and desktop layouts
- Custom university library hero photography

## Security and production notes
This is a portfolio project/demo. Before public deployment, configure a strong `SESSION_SECRET`, enable HTTPS and secure cookies, add CSRF protection, rate limiting, email verification, password reset, audit logging, database backups and file-upload validation/storage. The current assignment submission endpoint accepts text or a URL, not binary file uploads.
