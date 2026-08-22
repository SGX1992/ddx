update public.attendee_profiles
set first_name = 'Gauravi',
    last_name = 'Linjara',
    display_name = 'Gauravi Linjara'
where regexp_replace(lower(display_name), '[^a-z]', '', 'g') = 'gauravilinjara';
