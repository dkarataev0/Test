-- Атрибуция фото (обязательна для CC BY / CC BY-SA): автор, страница источника, ссылка на лицензию.
alter table recipe_images add column if not exists author text;
alter table recipe_images add column if not exists source_url text;
alter table recipe_images add column if not exists license_url text;
