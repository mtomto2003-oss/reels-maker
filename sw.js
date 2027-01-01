function autoSortProductData() {
  const rawText = document.getElementById('smartSort').value;
  if (!rawText.trim()) return;

  const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

  let imageUrl = '';
  let productUrl = '';
  let couponPrice = '';
  const briefLines = [];

  // أنماط التعرف على الروابط والصور والأسعار
  const urlRegex = /https?:\/\/[^\s]+/gi;
  const imageUrlRegex = /\.(jpg|jpeg|png|webp|gif)(\?.*)?$/i;
  const priceLineRegex = /(سعر|القسيمة|كوبون|بعد الخصم|السعر|price|coupon|discount|\$|ر\.س|ريال|د\.إ|SAR|USD)/i;
  const priceValueRegex = /(\d+[.,]?\d*\s?(ر\.س|ريال|د\.إ|جنيه|دولار|SAR|AED|USD|\$|€))/i;

  lines.forEach(line => {
    const urlsInLine = line.match(urlRegex) || [];

    // 1. فرز الروابط (رابط الصورة vs رابط المنتج)
    if (urlsInLine.length > 0) {
      urlsInLine.forEach(url => {
        const isExplicitImage =
          imageUrlRegex.test(url) ||
          /(صورة|تنزيل الصورة|image|img|photo|download)/i.test(line);

        if (isExplicitImage && !imageUrl) {
          imageUrl = url;
        } else if (!productUrl) {
          productUrl = url;
        }
      });

      // إذا كان السطر يحتوي على نص وصفي بجانب الرابط، نحتفظ بالنص للنبذة
      const textWithoutUrl = line
        .replace(urlRegex, '')
        .replace(/(رابط المنتج|رابط الصورة|تنزيل الصورة|صورة المنتج|Link|Image)\s*[:：\-]?/gi, '')
        .trim();
      if (textWithoutUrl.length > 8) {
        briefLines.push(textWithoutUrl);
      }
      return;
    }

    // 2. فرز سعر القسيمة
    if (!couponPrice && (priceLineRegex.test(line) || priceValueRegex.test(line))) {
      const matchedPrice = line.match(priceValueRegex);
      couponPrice = matchedPrice ? matchedPrice.trim() : line.replace(/(سعر القسيمة|السعر|بعد الخصم)\s*[:：\-]?/gi, '').trim();
      return;
    }

    // 3. باقي الأسطر تذهب لنبذة المنتج
    const cleanLine = line.replace(/(نبذة عن المنتج|وصف المنتج|المنتج)\s*[:：\-]?/gi, '').trim();
    if (cleanLine) {
      briefLines.push(cleanLine);
    }
  });

  // تعبئة الخانات تلقائياً
  if (imageUrl) {
    document.getElementById('imageDownloadLink').value = imageUrl;
    previewImageFromUrl(imageUrl);
  }
  if (productUrl) {
    document.getElementById('productLink').value = productUrl;
  }
  if (couponPrice) {
    document.getElementById('couponPrice').value = couponPrice;
  }
  if (briefLines.length > 0) {
    document.getElementById('productBrief').value = briefLines.join('\n');
  }
}

function previewImageFromUrl(url) {
  const img = document.getElementById('imagePreview');
  if (url && url.startsWith('http')) {
    img.src = url;
    img.style.display = 'block';
  } else {
    img.style.display = 'none';
  }
}

