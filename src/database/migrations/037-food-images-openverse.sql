-- Migration: bổ sung ảnh catalog từ Openverse cho các món đã kiểm tra ngữ nghĩa.
-- Openverse cung cấp ảnh có giấy phép mở; image_credit lưu creator/provider/license.
-- Không ghi đè ảnh đã có.

UPDATE foods SET image_url = 'https://live.staticflickr.com/1048/544003603_ab5e6a03c4_b.jpg', image_credit = 'avlxyz via Flickr (CC BY-SA 2.0)' WHERE food_name_vi = 'Ba tê' AND (image_url IS NULL OR btrim(image_url) = '');
UPDATE foods SET image_url = 'https://live.staticflickr.com/4357/37015516662_7ae61ae090_b.jpg', image_credit = 'Đam Mê Ẩm Thực via Flickr (CC BY-SA 2.0)' WHERE food_name_vi = 'Bánh bao nhân thịt' AND (image_url IS NULL OR btrim(image_url) = '');
UPDATE foods SET image_url = 'https://live.staticflickr.com/4373/37432231741_ae1a7062d0_b.jpg', image_credit = 'Đam Mê Ẩm Thực via Flickr (CC BY-SA 2.0)' WHERE food_name_vi = 'Bánh quẩy' AND (image_url IS NULL OR btrim(image_url) = '');
UPDATE foods SET image_url = 'https://live.staticflickr.com/6078/6030841301_1864300c39_b.jpg', image_credit = 'Gary Soup via Flickr (CC BY 2.0)' WHERE food_name_vi = 'Bắp xào' AND (image_url IS NULL OR btrim(image_url) = '');
UPDATE foods SET image_url = 'https://live.staticflickr.com/8427/7505912312_3873794190_z.jpg', image_credit = 'Phú Thịnh Co via Flickr (CC BY-SA 2.0)' WHERE food_name_vi = 'Bột cá' AND (image_url IS NULL OR btrim(image_url) = '');
UPDATE foods SET image_url = 'https://live.staticflickr.com/7425/16424665941_b999aaef88_b.jpg', image_credit = 'ezola via Flickr (CC BY-SA 2.0)' WHERE food_name_vi = 'Bột chiên' AND (image_url IS NULL OR btrim(image_url) = '');
UPDATE foods SET image_url = 'https://live.staticflickr.com/8027/7604799634_556487bbdf_b.jpg', image_credit = 'Phú Thịnh Co via Flickr (CC BY-SA 2.0)' WHERE food_name_vi = 'Bột ngô vàng' AND (image_url IS NULL OR btrim(image_url) = '');
UPDATE foods SET image_url = 'https://live.staticflickr.com/8485/8157880830_c7bea2a7e2_b.jpg', image_credit = 'vietdungbk1984 via Flickr (CC BY-ND 2.0)' WHERE food_name_vi = 'Bột sắn' AND (image_url IS NULL OR btrim(image_url) = '');
UPDATE foods SET image_url = 'https://live.staticflickr.com/1061/649376068_a1a1851879_b.jpg', image_credit = 'avlxyz via Flickr (CC BY-SA 2.0)' WHERE food_name_vi = 'Bún cá' AND (image_url IS NULL OR btrim(image_url) = '');
UPDATE foods SET image_url = 'https://live.staticflickr.com/3842/15125037212_1efd2cd97c_b.jpg', image_credit = 'insatiablemunch via Flickr (CC BY 2.0)' WHERE food_name_vi = 'Cá kho tộ' AND (image_url IS NULL OR btrim(image_url) = '');
