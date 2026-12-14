-- Migration: bổ sung ảnh Wikimedia đã xác minh cho một số món còn thiếu ảnh.
-- Chỉ cập nhật khi image_url còn NULL/rỗng, không ghi đè ảnh đã duyệt.

UPDATE foods
SET image_url = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0d/Banh_my_que.jpg/500px-Banh_my_que.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=thumbnail',
    image_credit = 'TieuThanh1990 (CC BY-SA 4.0)'
WHERE food_name_vi = 'Bánh mỳ' AND (image_url IS NULL OR btrim(image_url) = '');

UPDATE foods
SET image_url = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/73/Qua-bo-viet-nam.jpg/500px-Qua-bo-viet-nam.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=thumbnail',
    image_credit = 'Letrucdiem0309 (CC BY-SA 4.0)'
WHERE food_name_vi = 'Quả bơ' AND (image_url IS NULL OR btrim(image_url) = '');

UPDATE foods
SET image_url = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b4/Cha_ruoi.JPG/500px-Cha_ruoi.JPG?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=thumbnail',
    image_credit = 'Viethavvh at vi.wikipedia (Public domain)'
WHERE food_name_vi = 'Rươi' AND (image_url IS NULL OR btrim(image_url) = '');
