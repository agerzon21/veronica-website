-- Stand-in data for vero-preview only (hosting/cloady/boot.sh loads it when PREVIEW=1 and the gallery is empty).
-- Made-up clients and reviews; 14 of her public portfolio photos as the public site shows them (their files are in public/assets/photos).
-- Never loaded anywhere else: no real client, no real email, nothing from her database.
BEGIN;
INSERT INTO gallery_photos (slug, category, drive_file_id, drive_filename, title, alt, description, keywords, width, height, status, sort_order, published_at) VALUES
('beach-horse-ride-mountain-view', 'portraits', 'preview-stand-in-1', 'beach-horse-ride-mountain-view.jpg', 'Beach horse ride mountain view', 'Beach horse ride mountain view, a stand-in photo on the preview', 'A stand-in description on the preview.', ARRAY['portraits'], 2760, 1803, 'published', 19, now() - interval '1 days'),
('blue-gown-majesty-glacier', 'portraits', 'preview-stand-in-2', 'blue-gown-majesty-glacier.jpg', 'Blue gown majesty glacier', 'Blue gown majesty glacier, a stand-in photo on the preview', 'A stand-in description on the preview.', ARRAY['portraits'], 2000, 3146, 'published', 18, now() - interval '2 days'),
('chess-portrait-brown-suit', 'portraits', 'preview-stand-in-3', 'chess-portrait-brown-suit.jpg', 'Chess portrait brown suit', 'Chess portrait brown suit, a stand-in photo on the preview', 'A stand-in description on the preview.', ARRAY['portraits'], 2000, 3000, 'published', 17, now() - interval '3 days'),
('couple-kiss-tulip-field', 'portraits', 'preview-stand-in-4', 'couple-kiss-tulip-field.jpg', 'Couple kiss tulip field', 'Couple kiss tulip field, a stand-in photo on the preview', 'A stand-in description on the preview.', ARRAY['portraits'], 4000, 6000, 'published', 16, now() - interval '4 days'),
('bride-flowers-veil', 'weddings', 'preview-stand-in-5', 'bride-flowers-veil.jpg', 'Bride flowers veil', 'Bride flowers veil, a stand-in photo on the preview', 'A stand-in description on the preview.', ARRAY['weddings'], 3000, 1798, 'published', 15, now() - interval '5 days'),
('bride-greenhouse-serenity', 'weddings', 'preview-stand-in-6', 'bride-greenhouse-serenity.jpg', 'Bride greenhouse serenity', 'Bride greenhouse serenity, a stand-in photo on the preview', 'A stand-in description on the preview.', ARRAY['weddings'], 3000, 2000, 'published', 14, now() - interval '6 days'),
('bride-groom-ocean-mountains', 'weddings', 'preview-stand-in-7', 'bride-groom-ocean-mountains.jpg', 'Bride groom ocean mountains', 'Bride groom ocean mountains, a stand-in photo on the preview', 'A stand-in description on the preview.', ARRAY['weddings'], 4000, 6000, 'published', 13, now() - interval '7 days'),
('bridal-party-ceremony', 'weddings', 'preview-stand-in-8', 'bridal-party-ceremony.jpg', 'Bridal party ceremony', 'Bridal party ceremony, a stand-in photo on the preview', 'A stand-in description on the preview.', ARRAY['weddings'], 6000, 4000, 'published', 12, now() - interval '8 days'),
('autumn-park-family-fun', 'family', 'preview-stand-in-9', 'autumn-park-family-fun.jpg', 'Autumn park family fun', 'Autumn park family fun, a stand-in photo on the preview', 'A stand-in description on the preview.', ARRAY['family'], 2500, 1667, 'published', 11, now() - interval '9 days'),
('family-on-red-armchair', 'family', 'preview-stand-in-10', 'family-on-red-armchair.jpg', 'Family on red armchair', 'Family on red armchair, a stand-in photo on the preview', 'A stand-in description on the preview.', ARRAY['family'], 3333, 5000, 'published', 10, now() - interval '10 days'),
('family-white-beach', 'family', 'preview-stand-in-11', 'family-white-beach.jpg', 'Family white beach', 'Family white beach, a stand-in photo on the preview', 'A stand-in description on the preview.', ARRAY['family'], 2000, 1332, 'published', 9, now() - interval '11 days'),
('couples-ocean-maternity', 'maternity', 'preview-stand-in-12', 'couples-ocean-maternity.jpg', 'Couples ocean maternity', 'Couples ocean maternity, a stand-in photo on the preview', 'A stand-in description on the preview.', ARRAY['maternity'], 3000, 2000, 'published', 8, now() - interval '12 days'),
('elegant-studio-maternity-pose', 'maternity', 'preview-stand-in-13', 'elegant-studio-maternity-pose.jpg', 'Elegant studio maternity pose', 'Elegant studio maternity pose, a stand-in photo on the preview', 'A stand-in description on the preview.', ARRAY['maternity'], 1463, 2000, 'published', 7, now() - interval '13 days'),
('flowing-gown-maternity-sea', 'maternity', 'preview-stand-in-14', 'flowing-gown-maternity-sea.jpg', 'Flowing gown maternity sea', 'Flowing gown maternity sea, a stand-in photo on the preview', 'A stand-in description on the preview.', ARRAY['maternity'], 3000, 2092, 'published', 6, now() - interval '14 days');
INSERT INTO reviews (author_name, rating, text, publish_date, source, featured, visible, sort_order) VALUES
('Dana R. (stand-in)', 5, 'A stand-in review on the preview. The real reviews show here on vero.photography.', '2026-10-04', 'manual', true, true, 3),
('Lucía O. (stand-in)', 5, 'Another stand-in review, so the section has its usual shape on the preview.', '2026-09-12', 'manual', true, true, 2),
('Sam K. (stand-in)', 5, 'A third stand-in review. Nothing here comes from a real client.', '2026-08-20', 'manual', true, true, 1);
INSERT INTO client_portals (mode, session_type, partner_1_first_name, partner_2_first_name, partner_1_full_name, partner_2_full_name, client_display_name, client_email, event_date, gallery_password, gallery_title) VALUES
('simple', 'wedding', 'Dana', 'Lucía', 'Dana Reyes', 'Lucía Ortiz', 'Dana and Lucía', 'dana.reyes@example.com', '2027-06-12', 'stand-in-preview-1', 'Dana and Lucía (stand-in)'),
('simple', 'family', 'Sam', NULL, 'Sam Kim', NULL, 'The Kim family', 'sam.kim@example.com', '2027-03-20', 'stand-in-preview-2', 'The Kim family (stand-in)');
INSERT INTO journal_posts (slug, title, excerpt, body_markdown, cover_image_url, cover_image_alt, session_type, tags, status, published_at) VALUES
('preview-stand-in-story', 'A stand-in story for the preview', 'A made-up journal post so the journal has one on the preview.',
 'This post exists only on the preview, so the journal pages have something to show.

The real journal is on vero.photography.',
 '/assets/photos/weddings/bride-flowers-veil.webp', 'Bride with flowers and veil', 'wedding', ARRAY['wedding'], 'published', now() - interval '3 days');
COMMIT;
