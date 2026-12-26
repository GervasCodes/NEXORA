-- Freelance, creative and artist service categories. Safe to re-run: existing names/slugs are kept.
INSERT INTO service_categories (name, slug, description, display_order) VALUES
    ('Graphic Design', 'graphic-design', 'Logos, posters, branding and social media artwork', 20),
    ('Web & App Development', 'web-app-development', 'Websites, mobile apps, systems and fixes by freelance developers', 21),
    ('Writing & Translation', 'writing-translation', 'Content, CVs, editing and Swahili or English translation', 22),
    ('Digital Marketing', 'digital-marketing', 'Social media, adverts and online promotion', 23),
    ('Photography & Video', 'photography-video', 'Shoots, video editing and animation', 24),
    ('Music & Audio', 'music-audio', 'Production, voice-over, jingles and performers', 25),
    ('Drawing & Illustration', 'drawing-illustration', 'Portraits, sketches, paintings and illustration', 26),
    ('Crafts & Handmade', 'crafts-handmade', 'Beadwork, carving, weaving, tailoring and custom craft', 27),
    ('IT Support & Networking', 'it-support-networking', 'Computer repair, networks and technical support', 28),
    ('Virtual Assistant & Data Entry', 'virtual-assistant', 'Admin help, data entry and research', 29),
    ('Tutoring & Training', 'tutoring-training', 'Lessons, coaching and skills training', 30),
    ('Business & Accounting', 'business-accounting', 'Bookkeeping, plans and business advice', 31),
    ('Other Freelance Work', 'other-freelance', 'Any other freelance service', 32)
ON CONFLICT DO NOTHING;
