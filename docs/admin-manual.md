# EduBridge Myanmar administrator manual

Sign in at `/login` with an active administrator account and open `/admin`. Initial administrator provisioning is covered in the [deployment and authentication instructions](../README.md#authentication-setup).

## Manage accounts and invite instructors

1. Open **User management**. Find the account by email or filter by role, then select **Apply filters**.
2. Check the email, role, and status before selecting **Deactivate** or **Activate**. Enter the reason and confirm.
3. Deactivation revokes the account's sessions. Activation restores sign-in access for a verified account.

To provision an instructor, open **Instructors** and fill in **Invite an instructor** with the person's email, display name, and reason for the invitation. Select **Send invitation**. The instructor uses the emailed code to set a password at `/accept-invitation`. The instructor list shows **Email pending** until the invitation is accepted.

If an instructor cannot find the email or the code has expired, have them check spam and use **Request another code** on the invitation page with the invited email address.

## Review course submissions

1. Open **Course approval** and select a pending course.
2. Review the description, learning objectives, and curriculum. Open individual lessons and their resources to check the submitted material.
3. Select **Approve submission** or **Reject submission**. Enter a reason and confirm. For a rejection, describe what the instructor needs to fix before resubmitting.
4. After approval, the instructor publishes the course from their workspace.

## Moderate published courses and resolve reports

1. Open **Reported content** and select **Open** in **Report status**. Read the reason, then follow the course link to its moderation page.
2. To take a published course out of the catalog and pause learner access, choose **Hide course** in **Course moderation**, give a reason, and confirm.
3. When a moderated course is ready to return to the catalog, open it in **Course moderation**, choose **Restore course**, and confirm with a reason.
4. Return to **Reported content** and select **Resolve report**. Record the outcome and confirm. Use **Resolved** to review closed reports and their resolutions.

Resolving a report records its outcome. Apply any visibility changes separately in **Course moderation**. Hiding a course preserves enrollment and completion history.

## Maintain categories

Open **Categories**. Enter the category name and URL slug to create a category. Use **Existing categories** to update the name or slug, or select **Delete category** for a category that no courses use. Instructors select a category when creating a course.

## Review platform activity

Open **Overview** for counts of students, instructors, published courses, and pending reviews. Open **Platform analytics** for enrollment and completion metrics and the activity chart. The active-user count covers device activity in the last 30 days. Daily enrollment and lesson completion totals use UTC.

Use **Account settings** to change your display name and **Save changes** to apply it.
