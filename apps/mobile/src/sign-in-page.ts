/** Opened by the button below (see app/+native-intent.tsx). */
export const RETURN_URL = 'alto://return';

/**
 * What rclone shows in the browser after signing in, in place of its own page:
 * a Go html/template. rclone checks the sign-in only after showing it, so it
 * can't say yet that it worked. Alto comes back by itself after that; the
 * button is for when it can't. rclone takes it as one line.
 */
export const SIGN_IN_PAGE = `
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Alto</title>
<style>
:root { color-scheme: light dark; }
body { margin: 0; min-height: 90vh; display: flex; flex-direction: column; justify-content: center; align-items: center; padding: 0 32px; font-family: system-ui, sans-serif; text-align: center; }
h1 { font-size: 24px; font-weight: 400; margin: 0 0 12px; }
p { margin: 0 0 28px; opacity: 0.75; line-height: 1.5; }
a { box-sizing: border-box; width: 100%; max-width: 400px; padding: 18px; border-radius: 28px; background: #3b5b92; color: #ffffff; font-weight: 500; text-decoration: none; }
</style>
</head>
<body>
<h1>{{if .OK}}Almost done{{else}}Sign-in didn’t finish{{end}}</h1>
<p>{{if .OK}}Go back to Alto to finish adding your account.{{else}}{{.Description}}{{end}}</p>
<a href="${RETURN_URL}">Return to Alto</a>
</body>
</html>
`.replaceAll('\n', '');
