# DDX Public Profile, People, and Badge Design

## Goal

Make attendee discovery more useful and visually consistent while preserving the privacy boundary between public attendee information and connection-only contact details.

## Approved Experience

### Profile photo

- The Profile screen starts with a circular photo preview and an **Edit photo** action.
- The attendee can select a JPG, PNG, or WebP image up to 5 MB.
- The client crops the image visually with `object-fit: cover` and uploads a normalized WebP image when browser support allows; otherwise it uploads the validated original.
- Profile photos are intentionally public and may appear anywhere an attendee is visible.
- An upload failure leaves the existing photo unchanged and shows a retryable inline error.

### People directory

- Keep the current compact card structure.
- Each card shows the attendee photo, full name, role and company, plus a compact interests line when available.
- The LinkedIn action moves into the right-side action cluster, immediately beside Connect, Requested, or Connected.
- LinkedIn is omitted when no valid URL exists.
- The black DDX logo appears in the People header on the warm-paper background.
- The public directory is the pre-connection view. It never exposes email or phone.

### Connected profile

- Opening an established connection shows the existing detailed profile with role, company, location, interests, conversation prompt, email, and phone when provided.
- Opening or viewing an unconnected attendee exposes only the public directory fields: photo, name, role, company, location, interests, LinkedIn, and attendee type.
- Private notes and follow-up tags remain visible only to their author.

### Profile editor and privacy copy

- Keep separate first-name and last-name fields, followed by role, company, location, LinkedIn, interests, and conversation prompt.
- Use the black DDX logo and the existing DDX typography and warm-paper visual system.
- The privacy explanation states:
  - **Before you connect:** attendees see photo, name, role, company, location, interests, LinkedIn, and attendee type.
  - **After you connect:** email, phone when provided, and conversation prompt become available.
  - **Your notes stay private:** notes and follow-up tags are never shared.

### QR badge

- Replace the page heading “My QR” with the authenticated attendee's full name, falling back to display name and then “Your badge.”
- Keep the bottom navigation label “My QR” because it is short and describes the destination.
- The badge header displays the event label and attendee type, sourced from Supabase.
- Display labels are: `attendee` → Attendee, `speaker` → Speaker, `sponsor` → Partner, and `staff` → Staff.

## Architecture

### Supabase

- Add a public `profile-photos` Storage bucket.
- Object paths use the authenticated user's ID as the first folder segment.
- The public bucket serves profile photos without a listing policy; authenticated users may upload or delete only objects inside their own folder.
- Continue storing the final public URL in `attendee_profiles.avatar_url`.
- Extend the event-directory database function to return `avatar_url`, `job_title`, `profile_tags`, and `attendee_type` in addition to the current public fields.
- Do not add email or phone to the directory function.
- Continue using the existing connection view for connection-only fields.

### Application data flow

1. Profile photo selection is validated and previewed locally.
2. Saving uploads the image to the user's Storage folder.
3. The returned public URL is saved with the rest of the profile.
4. Directory loading maps the expanded public result into the public attendee view model.
5. The People cards render only public fields and keep request actions unchanged.
6. Event context supplies the signed-in attendee's name and attendee type to the QR screen and badge.

### React components

- Add a focused photo-uploader component responsible for selection, preview, validation, and upload status.
- Extend the existing profile form rather than creating a second editor.
- Extend directory and person-row models with photo, role, interests, and attendee type.
- Keep LinkedIn URL normalization in the shared data boundary.
- Extend the QR badge props with attendee name and type; keep the badge component presentation-only.

## Error Handling

- Unsupported or oversized photos show a specific inline message before upload.
- Storage or profile-save failures preserve the current photo and entered form data.
- Missing photos fall back to initials.
- Missing optional profile fields collapse without empty rows.
- Unknown attendee types display as Attendee.
- Invalid LinkedIn values are not rendered as links.

## Testing

- Unit tests cover photo validation, attendee-type labels, full-name fallbacks, LinkedIn placement/visibility, and public-field mapping.
- Component tests cover photo preview, upload failure, compact People cards, connected versus unconnected details, and QR headings.
- Data tests verify the directory response never includes email or phone.
- Migration checks verify public photo reads and owner-only writes.
- Mobile browser verification covers Profile, People, connected detail, and QR screens at common iPhone widths.

## Out of Scope

- Private or signed profile-photo URLs.
- A separate photo-cropping editor.
- Admin photo moderation.
- Changing the bottom navigation label from “My QR.”
- Exposing email or phone before a connection exists.
