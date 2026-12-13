# HTL-26 Hotel review reply UI test

## Setup

1. Start the backend and frontend with the normal development setup. Use a hotel that has at least one review without a hotel reply.
2. Sign in as the Hotel Moderator assigned to that hotel. The moderator must have completed any required first-login password change.

## Assigned moderator

1. Open the hotel page, such as `/hotels/<hotel-id>`, and scroll to **Reviews**.
2. Confirm each unanswered review has a **Reply to review** button.
3. Open one reply form. Confirm **Your reply** is labeled, the character count is shown, and **Send reply** is disabled while the text is blank.
4. Enter a short response and choose **Send reply**. Confirm a loading state appears while the request is pending.
5. Confirm the saved text appears as **Hotel reply** and the form/button disappear for that review.
6. Refresh the hotel page. Confirm the reply remains visible and no second reply action appears.

## Permission and error handling

1. Sign in as a Hotel Moderator assigned to a different hotel. Open the same hotel page and confirm no reply action appears.
2. Sign out and open the page as a guest. Confirm reviews remain readable and no reply action appears.
3. If two moderator sessions are available, submit a reply from one session and try the same review from the other. Confirm the second request shows the conflict message and **Refresh reviews** updates the review to show the saved reply.
4. Stop the backend before submitting a reply. Confirm a clear error appears in the form and the draft can be retried after the backend is restored.

## API checks represented by the frontend

- The browser sends `POST /api/reviews/<review-id>/reply` with `{ "text": "..." }` using the existing cookie-authenticated API client.
- The backend remains responsible for role, assigned-hotel ownership, input validation, and rejecting duplicate replies.
- A reply is limited to 1,000 characters. The UI trims surrounding whitespace before sending.
