-- SVG-персонаж (рисовка moti4k): образ получил лицо, причёску, фасон верха, низ, обувь и аксессуар.
-- Прежние поля {skin, hair, top} (цвет кожи, цвет волос, цвет толстовки) остаются как есть.
-- Новые поля — варианты, ближайшие к прежнему рисунку: овальное лицо, короткая стрижка, худи,
-- тёмные джинсы и белые кеды (как стартовые вещи гардероба), без аксессуара.
-- Купленные вещи (user_items) не меняются: надетые по-прежнему заменяют слот образа.
UPDATE "profiles"
SET "baseLook" = '{"face":"oval","hairStyle":"short","topStyle":"hoodie","bottom":"jeans","shoes":"white","accessory":"none"}'::jsonb || "baseLook"
WHERE "baseLook" IS NOT NULL AND jsonb_typeof("baseLook") = 'object';
