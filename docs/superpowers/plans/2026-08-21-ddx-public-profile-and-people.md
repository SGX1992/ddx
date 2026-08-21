# DDX Public Profile and People Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add public attendee photos and richer discovery cards, preserve connection-only contact privacy, and personalize the QR badge with the attendee's name and type.

**Architecture:** Supabase Storage owns public photo objects with owner-only writes, while the existing profile row stores the public URL. The public directory RPC expands only approved discovery fields; connected contact data continues through `my_connections`. React receives attendee type through the existing event projection and keeps photo preparation, data upload, and presentation in separate units.

**Tech Stack:** React 19, TypeScript, Tailwind CSS 4, shadcn/Radix primitives, Lucide, Supabase Postgres/Storage, Vitest, Node test runner, Playwright.

**Spec:** `docs/superpowers/specs/2026-08-21-ddx-public-profile-and-people-design.md`

## Global Constraints

- Profile photos are public; only their authenticated owner may insert, replace, or delete them.
- Public directory results must never include email or phone.
- Before connection, show photo, name, role, company, location, interests, LinkedIn, and attendee type.
- After connection, email, phone when provided, and conversation prompt become available.
- Private notes and follow-up tags remain author-only.
- Attendee labels are `attendee` → Attendee, `speaker` → Speaker, `sponsor` → Partner, and `staff` → Staff.
- The QR screen heading uses the attendee's full name; the bottom navigation remains “My QR.”
- Preserve the established DDX typography, warm-paper surfaces, black/yellow palette, and compact mobile layout.
- Do not add a photo-cropping editor, moderation system, or signed-image service.

---

## File Structure

- Create `supabase/migrations/20260821130000_add_public_profile_photos_and_directory_fields.sql`: Storage bucket/policies and public directory RPC contract.
- Create `src/react/lib/profile-photo.ts`: validate and normalize selected profile images without knowing about Supabase or React.
- Create `src/react/components/ddx/profile-photo-picker.tsx`: photo selection, preview, accessibility, and inline validation UI.
- Modify `src/data.js`: directory mapping and profile-photo upload/cleanup operations.
- Modify `src/app.js`: upload-before-profile-save transaction boundary and attendee-type projection.
- Modify `src/react/actions.ts`, `src/react/model.ts`, and `src/react/view-store.ts`: typed photo, directory, and registration interfaces.
- Modify `src/react/components/ddx/profile-form.tsx`: photo picker, payload, and approved privacy copy.
- Modify `src/react/components/ddx/person-row.tsx` and `directory-card.tsx`: photos, richer public details, and compact LinkedIn/request actions.
- Modify `src/react/components/ddx/qr-badge.tsx` and `src/react/screens/home-screen.tsx`: attendee name and type.
- Modify `src/react/screens/settings-screen.tsx`: black DDX mark on the warm-paper Profile screen.
- Modify focused tests under `tests/`, `tests/react/`, `supabase/tests/`, and `e2e/`.

---

### Task 1: Secure Public Photo Storage and Directory Contract

**Files:**
- Create: `supabase/migrations/20260821130000_add_public_profile_photos_and_directory_fields.sql`
- Modify: `supabase/tests/database-contract.sql`

**Interfaces:**
- Produces: public bucket `profile-photos` with public reads and owner-folder writes.
- Produces: `search_event_directory(uuid, text)` rows with `avatar_url text`, `job_title text`, `profile_tags text[]`, and `attendee_type text`, while excluding contact fields.

- [ ] **Step 1: Add failing database contract assertions**

Add assertions that the bucket is public with a 5 MB limit and that the directory return columns are exactly public fields:

```sql
select results_eq(
  $$select id, public, file_size_limit from storage.buckets where id = 'profile-photos'$$,
  $$values ('profile-photos'::text, true, 5242880::bigint)$$,
  'profile photos bucket is public and limited to 5 MB'
);

select results_eq(
  $$select pg_get_function_result('public.search_event_directory(uuid,text)'::regprocedure)$$,
  $$values ('TABLE(attendee_id uuid, display_name text, company text, location text, linkedin_url text, avatar_url text, job_title text, profile_tags text[], attendee_type text, connection_id uuid, request_id uuid, request_status text, request_direction text)'::text)$$,
  'directory exposes approved public fields only'
);
```

Add policy assertions for public `SELECT` and authenticated owner-folder `INSERT`, `UPDATE`, and `DELETE` on `storage.objects`.

- [ ] **Step 2: Run the database test to verify it fails**

Run: `supabase db reset && psql "$SUPABASE_DB_URL" -f supabase/tests/database-contract.sql`

Expected: FAIL because the bucket, policies, and expanded RPC result do not exist.

- [ ] **Step 3: Add the migration**

Create the bucket and policies with exact ownership checks:

```sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-photos',
  'profile-photos',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "profile photos are publicly readable"
on storage.objects for select to public
using (bucket_id = 'profile-photos');

create policy "users upload their own profile photos"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'profile-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy "users update their own profile photos"
on storage.objects for update to authenticated
using (
  bucket_id = 'profile-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
)
with check (
  bucket_id = 'profile-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy "users delete their own profile photos"
on storage.objects for delete to authenticated
using (
  bucket_id = 'profile-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
```

Drop and recreate `search_event_directory(uuid, text)` because PostgreSQL cannot replace a function with a changed table return type. Select `profile.avatar_url`, `profile.job_title`, `profile.tags`, and `registration.attendee_type`; retain the existing authorization join, request calculation, search expression, ordering, revokes, and authenticated execute grant. Do not select from `attendee_contacts` except for `linkedin_url`.

- [ ] **Step 4: Run the database contract**

Run: `supabase db reset && psql "$SUPABASE_DB_URL" -f supabase/tests/database-contract.sql`

Expected: PASS, including the policy and return-column assertions.

- [ ] **Step 5: Commit the database boundary**

```bash
git add supabase/migrations/20260821130000_add_public_profile_photos_and_directory_fields.sql supabase/tests/database-contract.sql
git commit -m "feat: add secure public profile photos"
```

---

### Task 2: Photo Preparation and Supabase Upload Service

**Files:**
- Create: `src/react/lib/profile-photo.ts`
- Create: `tests/react/profile-photo.test.ts`
- Modify: `src/data.js`
- Modify: `tests/data.test.mjs`

**Interfaces:**
- Produces: `validateProfilePhoto(file: Blob): void`.
- Produces: `prepareProfilePhoto(file: File): Promise<Blob>` returning WebP when `createImageBitmap` and `OffscreenCanvas` are available, otherwise the validated original.
- Produces: `data.uploadProfilePhoto(photo: Blob): Promise<{ path: string; publicUrl: string }>`.
- Produces: `data.removeProfilePhoto(path: string): Promise<void>`.

- [ ] **Step 1: Write failing photo-validation tests**

```ts
it('accepts jpeg, png, and webp files up to 5 MB', () => {
  expect(() => validateProfilePhoto(new File(['x'], 'me.jpg', { type: 'image/jpeg' }))).not.toThrow()
})

it('rejects unsupported and oversized photos with exact messages', () => {
  expect(() => validateProfilePhoto(new File(['x'], 'me.gif', { type: 'image/gif' })))
    .toThrow('Choose a JPG, PNG, or WebP image.')
  const large = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' })
  expect(() => validateProfilePhoto(large)).toThrow('Choose an image smaller than 5 MB.')
})
```

- [ ] **Step 2: Run the focused test to verify it fails**

Run: `npx vitest run tests/react/profile-photo.test.ts`

Expected: FAIL because `profile-photo.ts` does not exist.

- [ ] **Step 3: Implement photo validation and progressive normalization**

```ts
const MAX_PROFILE_PHOTO_BYTES = 5 * 1024 * 1024
const PROFILE_PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

export function validateProfilePhoto(file: Blob) {
  if (!PROFILE_PHOTO_TYPES.has(file.type)) throw new TypeError('Choose a JPG, PNG, or WebP image.')
  if (file.size > MAX_PROFILE_PHOTO_BYTES) throw new RangeError('Choose an image smaller than 5 MB.')
}

export async function prepareProfilePhoto(file: File): Promise<Blob> {
  validateProfilePhoto(file)
  if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas !== 'function') return file
  const bitmap = await createImageBitmap(file)
  const side = Math.min(bitmap.width, bitmap.height)
  const canvas = new OffscreenCanvas(512, 512)
  const context = canvas.getContext('2d')
  if (!context) return file
  context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 512, 512)
  bitmap.close()
  return canvas.convertToBlob({ type: 'image/webp', quality: 0.86 })
}
```

- [ ] **Step 4: Write failing data-service upload tests**

Add a Supabase mock that records `auth.getUser`, `storage.from('profile-photos').upload`, `getPublicUrl`, and `remove`. Assert:

```js
assert.deepEqual(await data.uploadProfilePhoto(photo), {
  path: 'auth-user-1/avatar-fixed-id.webp',
  publicUrl: 'https://project.supabase.co/storage/v1/object/public/profile-photos/auth-user-1/avatar-fixed-id.webp',
})
assert.deepEqual(storageCalls[0], ['upload', 'auth-user-1/avatar-fixed-id.webp', photo, {
  cacheControl: '3600', contentType: 'image/webp', upsert: false,
}])
```

Inject `randomId: () => 'fixed-id'` into `createDataService` for deterministic tests.

- [ ] **Step 5: Run the data test to verify it fails**

Run: `node --test tests/data.test.mjs`

Expected: FAIL because the upload and remove operations are absent.

- [ ] **Step 6: Implement storage operations**

Resolve the authenticated user with `client.auth.getUser()`, build `${user.id}/avatar-${randomId()}.${extension}`, upload with `upsert: false`, and return `getPublicUrl(path).data.publicUrl`. `removeProfilePhoto(path)` must call `.remove([path])` and propagate Supabase errors through `unwrap`.

- [ ] **Step 7: Run focused tests**

Run: `npx vitest run tests/react/profile-photo.test.ts && node --test tests/data.test.mjs`

Expected: PASS.

- [ ] **Step 8: Commit the photo service**

```bash
git add src/react/lib/profile-photo.ts tests/react/profile-photo.test.ts src/data.js tests/data.test.mjs
git commit -m "feat: prepare and upload profile photos"
```

---

### Task 3: Profile Photo Picker and Save Boundary

**Files:**
- Create: `src/react/components/ddx/profile-photo-picker.tsx`
- Modify: `src/react/actions.ts`
- Modify: `src/react/components/ddx/profile-form.tsx`
- Modify: `src/react/screens/onboard-screen.tsx`
- Modify: `src/react/screens/settings-screen.tsx`
- Modify: `src/app.js`
- Modify: `tests/react/identity-flow.test.tsx`
- Modify: `tests/react/controller-bridge.test.ts`

**Interfaces:**
- Consumes: `prepareProfilePhoto(file: File): Promise<Blob>` and data-service upload/remove operations from Task 2.
- Produces: `ProfileInput.avatarFile?: Blob`.
- Produces: `ProfilePhotoPicker({ currentUrl, disabled, displayName, onChange })` where `onChange(photo: Blob | null): void`.

- [ ] **Step 1: Write failing Profile flow tests**

Add tests that assert the public DDX mark, current photo/initial fallback, accessible file input, local preview, and exact privacy copy:

```ts
expect(screen.getByRole('img', { name: 'Gauravi Linjara' })).toBeVisible()
expect(screen.getByRole('button', { name: 'Edit photo' })).toBeVisible()
expect(screen.getByText(/photo, name, role, company, location, interests, LinkedIn, and attendee type/i)).toBeVisible()
expect(screen.getByText(/email, phone when provided, and conversation prompt/i)).toBeVisible()
```

Select a valid `File`, submit, and assert `actions.saveProfile` receives `avatarFile: expect.any(Blob)`. Select a GIF and assert the exact validation message appears without changing the preview.

- [ ] **Step 2: Run the identity test to verify it fails**

Run: `npx vitest run tests/react/identity-flow.test.tsx`

Expected: FAIL because the photo picker and revised copy are absent.

- [ ] **Step 3: Build the focused picker**

Use a visually hidden `<input type="file" accept="image/jpeg,image/png,image/webp">`, a circular 88 px preview, and an **Edit photo** button that activates the input. Revoke every object URL during replacement and unmount. Show validation/preparation errors in an `aria-live="polite"` element and keep the previous preview when preparation fails.

- [ ] **Step 4: Integrate the picker and approved visual language**

Add `avatarFile?: Blob` to `ProfileInput`, keep it outside `ProfileDraft`, and include it only when a new image is selected. Put the picker above the identity field card. Add `<DdxWordmark />` to the Profile screen using the existing black asset on the warm-paper surface. Replace all three privacy paragraphs with the exact approved content from the spec.

- [ ] **Step 5: Write failing controller save tests**

Assert the order and rollback boundary:

```ts
expect(data.uploadProfilePhoto).toHaveBeenCalledBefore(data.updateProfile)
expect(data.updateProfile).toHaveBeenCalledWith(expect.objectContaining({ avatarUrl: uploaded.publicUrl }))
```

For a rejected `updateProfile`, assert `removeProfilePhoto(uploaded.path)` is called and the previous profile stays rendered.

- [ ] **Step 6: Run the controller test to verify it fails**

Run: `npx vitest run tests/react/controller-bridge.test.ts`

Expected: FAIL because `saveProfile` does not upload or clean up a selected photo.

- [ ] **Step 7: Implement upload-before-save with cleanup**

Keep `avatarFile` out of `sanitizeProfilePatch`. In `saveProfile`, upload it first, add `avatarUrl` to the safe patch, then update the profile. If updating fails after a successful upload, call `removeProfilePhoto(upload.path)` before showing the safe error. Existing saves without `avatarFile` must not call Storage.

- [ ] **Step 8: Run identity and controller tests**

Run: `npx vitest run tests/react/identity-flow.test.tsx tests/react/controller-bridge.test.ts`

Expected: PASS.

- [ ] **Step 9: Commit the Profile flow**

```bash
git add src/react/components/ddx/profile-photo-picker.tsx src/react/actions.ts src/react/components/ddx/profile-form.tsx src/react/screens/onboard-screen.tsx src/react/screens/settings-screen.tsx src/app.js tests/react/identity-flow.test.tsx tests/react/controller-bridge.test.ts
git commit -m "feat: let attendees edit profile photos"
```

---

### Task 4: Rich Compact People Cards

**Files:**
- Modify: `src/react/model.ts`
- Modify: `src/react/view-store.ts`
- Modify: `src/data.js`
- Modify: `src/app.js`
- Modify: `src/react/components/ddx/person-row.tsx`
- Modify: `src/react/components/ddx/directory-card.tsx`
- Modify: `src/react/screens/list-screen.tsx`
- Modify: `tests/data.test.mjs`
- Modify: `tests/react/view-store.test.ts`
- Modify: `tests/react/people-flow.test.tsx`

**Interfaces:**
- Consumes: expanded `search_event_directory` rows from Task 1.
- Produces: `PublicDirectoryPersonView` with `avatarUrl`, `jobTitle`, `profileTags`, and `attendeeType`.
- Produces: `PersonRow.avatarUrl?: string | null` with initials fallback.

- [ ] **Step 1: Extend failing data and view projection tests**

Assert a directory row maps to:

```ts
{
  attendeeId: MAYA_ID,
  displayName: 'Maya Chen',
  avatarUrl: 'https://images.example/maya.webp',
  jobTitle: 'Head of Design',
  company: 'Dscout',
  location: 'San Diego, CA',
  profileTags: ['research', 'AI'],
  attendeeType: 'speaker',
  linkedinUrl: 'https://www.linkedin.com/in/mayachen',
  connectionId: null,
  requestId: null,
  requestStatus: null,
  requestDirection: null,
}
```

Also assert serializing the projected directory contains neither `email` nor `phone`.

- [ ] **Step 2: Run projection tests to verify they fail**

Run: `node --test tests/data.test.mjs && npx vitest run tests/react/view-store.test.ts`

Expected: FAIL on the four new public fields.

- [ ] **Step 3: Extend mappings and types**

Add `AttendeeType = 'attendee' | 'speaker' | 'sponsor' | 'staff'`, normalize unknown values to `attendee`, and add the four fields through `normalizeDirectoryAttendee`, `normalizeDirectoryPerson`, `projectDirectoryPerson`, and `PublicDirectoryPersonView`.

- [ ] **Step 4: Write failing card tests**

Render Maya with a photo, role, tags, LinkedIn, and a request action. Assert:

```ts
const card = screen.getByRole('article', { name: 'Maya Chen' })
expect(within(card).getByRole('img', { name: 'Maya Chen' })).toHaveAttribute('src', PUBLIC_MAYA.avatarUrl)
expect(within(card).getByText('Head of Design · Dscout')).toBeVisible()
expect(within(card).getByText('research · AI')).toBeVisible()
const actions = within(card).getByTestId('directory-actions')
expect(within(actions).getByRole('link', { name: 'Open Maya Chen on LinkedIn' })).toBeVisible()
expect(within(actions).getByRole('button', { name: 'Request to connect with Maya Chen' })).toBeVisible()
```

Add a no-photo/no-LinkedIn case that shows initials and omits the link.

- [ ] **Step 5: Run the People test to verify it fails**

Run: `npx vitest run tests/react/people-flow.test.tsx`

Expected: FAIL because LinkedIn remains below the card and photos/public metadata are absent.

- [ ] **Step 6: Implement the compact card**

Render `avatarUrl` as a circular image with `object-cover`, falling back to initials through an image error state. Render role/company on one truncated line and at most three interests on one compact line. Move the LinkedIn link into the `data-testid="directory-actions"` cluster immediately before the request control; make it a 44 px circular blue action with a screen-reader label. Keep incoming request buttons and connected behavior unchanged.

Update local search to include `jobTitle` and `profileTags`, matching the server search contract.

- [ ] **Step 7: Run People, data, and projection tests**

Run: `node --test tests/data.test.mjs && npx vitest run tests/react/people-flow.test.tsx tests/react/view-store.test.ts`

Expected: PASS.

- [ ] **Step 8: Commit the public People design**

```bash
git add src/react/model.ts src/react/view-store.ts src/data.js src/app.js src/react/components/ddx/person-row.tsx src/react/components/ddx/directory-card.tsx src/react/screens/list-screen.tsx tests/data.test.mjs tests/react/view-store.test.ts tests/react/people-flow.test.tsx
git commit -m "feat: enrich public attendee cards"
```

---

### Task 5: Personalized QR Badge and Connection Detail

**Files:**
- Modify: `src/app.js`
- Modify: `src/react/model.ts`
- Modify: `src/react/view-store.ts`
- Modify: `src/react/components/ddx/qr-badge.tsx`
- Modify: `src/react/components/ddx/person-detail.tsx`
- Modify: `src/react/screens/home-screen.tsx`
- Modify: `tests/react/view-store.test.ts`
- Modify: `tests/react/identity-flow.test.tsx`
- Modify: `tests/react/people-flow.test.tsx`

**Interfaces:**
- Produces: `RegistrationView = { attendeeType: AttendeeType }` on `DdxViewSnapshot.registration`.
- Produces: `attendeeTypeLabel(value: AttendeeType | null): string`.
- Consumes: authenticated `ProfileView` and `RegistrationView` in Home/QR.

- [ ] **Step 1: Write failing attendee-type projection tests**

Render an event projection containing `registration: { attendeeType: 'sponsor' }` and assert `snapshot.registration` equals `{ attendeeType: 'sponsor' }`. Clear private state and assert `registration` becomes `null`.

- [ ] **Step 2: Run the view-store test to verify it fails**

Run: `npx vitest run tests/react/view-store.test.ts`

Expected: FAIL because registration is not projected.

- [ ] **Step 3: Project registration safely**

Carry `eventContext.registration.attendeeType` through `updateViewMaps`, pass it in `views.renderEvent`, normalize it with the `AttendeeType` union, store it as `DdxViewSnapshot.registration`, and clear it with all other private state.

- [ ] **Step 4: Write failing QR and detail tests**

Assert the Home screen heading is `Gauravi Linjara`, the badge contains `DDX ’26 · Partner`, and the navigation still contains `My QR`. Assert `attendee` renders `Attendee` and unknown values fall back to `Attendee`.

For connected Maya, assert the detail header uses `avatarUrl`, email and phone remain visible, and private notes remain present only on the connected detail screen. For the directory screen, assert the same email and phone are absent.

- [ ] **Step 5: Run focused tests to verify they fail**

Run: `npx vitest run tests/react/identity-flow.test.tsx tests/react/people-flow.test.tsx`

Expected: FAIL on the personalized QR heading/type and avatar detail.

- [ ] **Step 6: Implement the personalized badge and connected detail**

Derive the heading in order: trimmed `firstName + lastName`, `displayName`, then `Your badge`. Pass the normalized label to `QrBadge` and replace the static badge header. Pass `avatarUrl` into the connected `PersonRow`. Do not add public email/phone paths or a second public detail route.

- [ ] **Step 7: Run focused tests**

Run: `npx vitest run tests/react/view-store.test.ts tests/react/identity-flow.test.tsx tests/react/people-flow.test.tsx`

Expected: PASS.

- [ ] **Step 8: Commit the badge and detail flow**

```bash
git add src/app.js src/react/model.ts src/react/view-store.ts src/react/components/ddx/qr-badge.tsx src/react/components/ddx/person-detail.tsx src/react/screens/home-screen.tsx tests/react/view-store.test.ts tests/react/identity-flow.test.tsx tests/react/people-flow.test.tsx
git commit -m "feat: personalize attendee badges"
```

---

### Task 6: Mobile Regression and Release Verification

**Files:**
- Modify: `e2e/fixtures/ddx-services.ts`
- Modify: `e2e/ddx-mobile.spec.ts`
- Modify if required by failures: `src/react/styles/globals.css`

**Interfaces:**
- Consumes: completed Profile, People, connected detail, and QR flows.
- Produces: mobile regression coverage for the approved experience.

- [ ] **Step 1: Add mobile fixture data**

Provide a public photo URL, role, interests, LinkedIn, and `attendeeType: 'sponsor'` for a directory attendee and the current user. Keep email and phone only in the connected-person fixture.

- [ ] **Step 2: Add failing mobile assertions**

At the existing mobile viewport, assert:

```ts
await expect(page.getByRole('heading', { name: 'Gauravi Linjara' })).toBeVisible()
await expect(page.getByText("DDX ’26 · Partner")).toBeVisible()
await page.getByRole('button', { name: 'People' }).click()
await expect(page.getByTestId('directory-actions')).toBeVisible()
await expect(page.getByText('maya@example.test')).toHaveCount(0)
await page.getByRole('button', { name: 'Profile' }).click()
await expect(page.getByRole('button', { name: 'Edit photo' })).toBeVisible()
```

Also assert `document.documentElement.scrollWidth <= window.innerWidth` on Profile and People.

- [ ] **Step 3: Run mobile E2E to verify failures are meaningful**

Run: `npx playwright test e2e/ddx-mobile.spec.ts`

Expected: FAIL only where fixtures or final mobile layout need updating.

- [ ] **Step 4: Fix mobile-only overflow if the assertions expose it**

Use existing max-width containers, `min-w-0`, truncation, and safe-area spacing. Do not introduce desktop-specific card widths or change the global visual language.

- [ ] **Step 5: Run the full verification suite**

Run: `npm run test:all && npm run build && npm run audit:react && npx playwright test e2e/ddx-mobile.spec.ts`

Expected: all unit/component tests PASS, production build succeeds, React audit passes, and mobile E2E passes.

- [ ] **Step 6: Inspect the final mobile screens**

Capture Profile, People, connected detail, and QR at 390 × 844. Verify photo cropping, action alignment, DDX logo contrast, public/private field boundaries, and no horizontal overflow.

- [ ] **Step 7: Commit verification changes**

```bash
git add e2e/fixtures/ddx-services.ts e2e/ddx-mobile.spec.ts src/react/styles/globals.css
git commit -m "test: cover public profiles on mobile"
```

- [ ] **Step 8: Deployment gate**

Do not apply the new Supabase migration or deploy the React build until the user approves those external changes. At that point, apply the migration first, deploy the application second, and verify the live public/private contract with separate connected and unconnected accounts.
