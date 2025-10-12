// Example of requiring the csurf module
const csrf = require('csurf');

// Correct usage with middleware
const express = require('express');
const app = express();

app.use(csrf()); // This should match the rule
app.use((req, res, next) => {
  res.locals.csrfToken = req.csrfToken();
  next();
});

// Another variation using csurf
const csurf = require('csurf');
app.use(csurf()); // This should also match the rule

// Incorrect or unrelated usage (should not match the rule)
const helmet = require('helmet');
app.use(helmet()); // No CSRF protection here

// Example where CSRF protection is declared but not used
const csurfMiddleware = csrf; // No actual usage, should not match the rule

module.exports = app;
