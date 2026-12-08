// MAĞAZA KATEQORİYALARI — obyektin (mağazanın) fəaliyyət sahələri.
// Sorğu məhz bu kateqoriya üzrə mağazalara göndərilir. Backend-dəki
// services/storeCategories.ts ilə eyni siyahıdır.
export const STORE_CATEGORIES = [
  "Nəqliyyat", "Avtomobil ehtiyat hissələri", "Daşınmaz əmlak", "Elektronika",
  "Məişət texnikası", "Ev və bağ", "Tikinti və təmir", "Geyim və aksesuar",
  "Gözəllik və sağlamlıq", "Uşaq aləmi", "Hobbi və idman", "Dəftərxana və ofis ləvazimatı",
  "Heyvanlar", "Kənd təsərrüfatı", "Ərzaq və qida məhsulları",
  "İş elanları", "Xidmətlər", "Turizm, istirahət və məkan", "Digər",
];

// Sorğuya uyğun olmayanlar (əmlak, iş, xidmət və s. ayrıca axınlardır).
const NOT_FOR_REQUESTS = new Set(["Daşınmaz əmlak", "İş elanları", "Xidmətlər", "Turizm, istirahət və məkan", "Digər"]);
/** Sorğuda və «alış pəncərəsi»ndə seçilə bilən mağaza kateqoriyaları. */
export const REQUEST_STORE_CATEGORIES = STORE_CATEGORIES.filter((c) => !NOT_FOR_REQUESTS.has(c));
