# Blogg Web

A simple blog web app built with Express and EJS.

## Features

- User registration and login with hashed passwords (bcrypt)
- Session-based authentication
- Create, read, edit, and delete blog posts
- Post ownership protection (only the author can edit/delete their post)
- Optional image upload for posts using multer
- Dual storage mode:
  - MongoDB mode (if MONGODB_URI is provided)
  - In-memory local mode (if MONGODB_URI is missing)
- Demo users auto-seeded on startup:
  - username: krishna, password: krishna
  - username: ayush, password: ayush

## Tech Stack

- Node.js
- Express
- EJS
- express-session
- connect-mongo
- Mongoose
- bcrypt
- multer

## Project Structure

```text
app.js
package.json
public/
  css/
    styles.css
  uploads/
views/
  compose.ejs
  edit.ejs
  home.ejs
  login.ejs
  post.ejs
  register.ejs
```

## Prerequisites

- Node.js 18+
- npm
- MongoDB (optional, only if you want persistent DB storage)

## Installation

1. Install dependencies:

```bash
npm install
```

2. Create environment file:

```bash
cp .env.example .env
```

3. Set environment variables in .env (optional for local in-memory mode):

```env
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster-url>/<database-name>?retryWrites=true&w=majority
SESSION_SECRET=replace-with-a-long-random-secret
PORT=3000
```

## Run Locally

### Option A: Without MongoDB (in-memory mode)

If MONGODB_URI is not set, the app runs in local in-memory mode automatically.

```bash
unset MONGODB_URI
npm start
```

Notes:

- Data is lost when the server restarts in this mode.
- Demo users are created at startup.

### Option B: With MongoDB (persistent mode)

1. Set a valid MONGODB_URI in .env.
2. Start the app:

```bash
npm start
```

## Default Demo Accounts

- krishna / krishna
- ayush / ayush

These users are seeded if they do not already exist.

## Scripts

- Start server:

```bash
npm start
```

## Deployment Notes

This is a dynamic Node.js app and cannot be hosted directly on GitHub Pages.

Use platforms like:

- Render
- Railway
- Fly.io

Recommended environment variables in production:

- MONGODB_URI
- SESSION_SECRET
- NODE_ENV=production
- PORT (provided by host)

## Important Upload Note

Images are currently saved to local disk in public/uploads.

On many cloud platforms, local disk may be ephemeral, so uploads can be lost after redeploy or restart.
For production, use a managed storage provider (for example Cloudinary or AWS S3).

## License

ISC
