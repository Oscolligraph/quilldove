/* Quilldove · English copy for the local profile card and dialog (profile.js). */
(function () {
  'use strict';
  if (!window.QI18n) return;
  window.QI18n.add('en', {
    // Sidebar card
    '本地资料，仅保存在此设备': 'Local profile, stored only on this device',
    '编辑个人资料：{name}': 'Edit profile: {name}',
    '编辑个人资料': 'Edit profile',
    '本地用户': 'Local user',

    // Profile dialog
    '个人资料': 'Profile',
    '关闭个人资料': 'Close profile',
    '个人资料只保存在此设备。昵称和头像仅作为本机显示，不会上传、不会联网，也不关联任何账号。': 'Your profile is stored only on this device. The nickname and avatar are for local display only — nothing is uploaded, no network is used, and no account is linked.',
    '头像': 'Avatar',
    '头像预览': 'Avatar preview',
    '选择本地图片': 'Choose local image',
    '处理中…': 'Processing…',
    '恢复默认头像': 'Use default avatar',
    '图片仅在本机裁切并保存，不会上传或联网。': 'The image is cropped and saved only on this device. Nothing is uploaded and no network is used.',
    '昵称': 'Nickname',
    '留空时使用默认昵称': 'Leave blank to use the default nickname',
    '最多 24 个字符；留空时使用默认昵称。': 'Up to 24 characters. Leave blank to use the default nickname.',
    '取消': 'Cancel',
    '保存': 'Save',
    '已保存本地资料。': 'Profile saved on this device.',

    // Avatar errors
    '请选择图片文件（JPEG、PNG、WebP、GIF 或 BMP）。': 'Please choose an image file (JPEG, PNG, WebP, GIF, or BMP).',
    '图片太大，请选择小于 25 MB 的图片。': 'This image is too large. Please choose an image under 25 MB.',
    '无法读取这张图片，请换一张重试。': "Couldn't read this image. Please try another one.",
    '头像图片超过 300 KB，请换一张更简单的图片。': 'The avatar is larger than 300 KB. Please try a simpler image.'
  });
})();
