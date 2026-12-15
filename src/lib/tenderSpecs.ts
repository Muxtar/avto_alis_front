// SORĞU üçün kateqoriyaya xas tələblər — qarşı tərəf konkret nə istənildiyini bilsin.
//   Elektronika › Telefonlar  → marka, model, yaddaş, RAM, rəng, zəmanət
//   Nəqliyyat                 → marka, model, il, yanacaq, sürətlər qutusu, yürüş, rəng
// Alt kateqoriyanın öz siyahısı yoxdursa, əsas kateqoriyanın siyahısı götürülür.
import { CATEGORIES, getCategoryAttrs } from "@/lib/categories";
import { brandNames, getModels, years } from "@/lib/vehicleData";

export interface SpecDef {
  label: string;                       // həm sahənin adı, həm də saxlanan açar
  type: "select" | "text" | "number";
  options?: string[];
  suffix?: string;
  placeholder?: string;
  modelOf?: string;                    // seçimlər bu sahədəki markanın modelləridir
}

const sel = (label: string, options: string[]): SpecDef => ({ label, type: "select", options });
const txt = (label: string, placeholder?: string): SpecDef => ({ label, type: "text", placeholder });
const num = (label: string, suffix?: string): SpecDef => ({ label, type: "number", suffix });

const COLOR = sel("Rəng", ["Qara", "Ağ", "Boz", "Gümüşü", "Qızılı", "Göy", "Yaşıl", "Qırmızı", "Bənövşəyi", "Çəhrayı", "Bej", "Qəhvəyi"]);
const WARRANTY = sel("Zəmanət", ["Rəsmi zəmanətli", "Mağaza zəmanəti", "Zəmanətsiz"]);
const STORAGE = sel("Yaddaş", ["32 GB", "64 GB", "128 GB", "256 GB", "512 GB", "1 TB", "2 TB"]);
const RAM = sel("Operativ yaddaş", ["4 GB", "6 GB", "8 GB", "12 GB", "16 GB", "32 GB", "64 GB"]);
const PHONE_BRANDS = ["Apple", "Samsung", "Xiaomi", "Honor", "Huawei", "Google", "OnePlus", "Realme", "Oppo", "Vivo", "Nokia", "Tecno", "Infinix"];
const PC_BRANDS = ["Apple", "HP", "Lenovo", "Dell", "Asus", "Acer", "MSI", "Huawei", "Samsung"];
const TV_BRANDS = ["Samsung", "LG", "Sony", "Xiaomi", "TCL", "Hisense", "Philips", "Toshiba"];
const APPLIANCE_BRANDS = ["Samsung", "LG", "Bosch", "Beko", "Indesit", "Hotpoint", "Electrolux", "Siemens", "Arçelik", "Midea", "Gree", "Philips"];

const VEHICLE: SpecDef[] = [
  sel("Marka", brandNames),
  { label: "Model", type: "select", modelOf: "Marka" },
  sel("Buraxılış ili", years),
  sel("Yanacaq", ["Benzin", "Dizel", "Qaz", "Hibrid", "Plug-in hibrid", "Elektrik"]),
  sel("Sürətlər qutusu", ["Avtomat", "Mexaniki", "Robot", "Variator"]),
  num("Yürüş (ən çox)", "km"),
  COLOR,
];
const PART: SpecDef[] = [
  sel("Avtomobilin markası", brandNames),
  { label: "Avtomobilin modeli", type: "select", modelOf: "Avtomobilin markası" },
  sel("Avtomobilin ili", years),
  sel("Hissənin növü", ["Orijinal", "Analoq", "İşlənmiş orijinal"]),
  txt("Hissənin kodu", "OEM / artikul"),
];

// Alt kateqoriya üzrə («Ana › Alt»).
const BY_SUB: Record<string, SpecDef[]> = {
  "Elektronika › Telefonlar": [sel("Marka", PHONE_BRANDS), txt("Model", "məs. 17 Pro Max"), STORAGE, RAM, COLOR, WARRANTY],
  "Elektronika › Planşetlər": [sel("Marka", ["Apple", "Samsung", "Xiaomi", "Lenovo", "Huawei", "Honor"]), txt("Model"), STORAGE, sel("Ekran", ["8\"", "10\"", "11\"", "12\"", "13\""]), COLOR, WARRANTY],
  "Elektronika › Noutbuklar": [sel("Marka", PC_BRANDS), txt("Prosessor", "məs. Core i7, M3"), RAM, sel("Yaddaş (SSD)", ["256 GB", "512 GB", "1 TB", "2 TB"]), sel("Ekran", ["13\"", "14\"", "15.6\"", "16\"", "17\""]), WARRANTY],
  "Elektronika › Kompüterlər": [sel("Marka", PC_BRANDS), txt("Prosessor", "məs. Ryzen 7"), RAM, sel("Yaddaş (SSD)", ["256 GB", "512 GB", "1 TB", "2 TB"]), txt("Video kart"), WARRANTY],
  "Elektronika › TV və proyektorlar": [sel("Marka", TV_BRANDS), sel("Ekran ölçüsü", ["32\"", "43\"", "50\"", "55\"", "65\"", "75\"", "85\""]), sel("Keyfiyyət", ["Full HD", "4K", "8K"]), sel("Smart TV", ["Bəli", "Xeyr"]), WARRANTY],
  "Elektronika › Smart saat və qurğular": [sel("Marka", ["Apple", "Samsung", "Xiaomi", "Huawei", "Garmin", "Amazfit"]), txt("Model"), COLOR, WARRANTY],
  "Elektronika › Oyun konsolları": [txt("Model", "məs. PlayStation 5 Slim"), sel("Yaddaş", ["500 GB", "825 GB", "1 TB", "2 TB"]), WARRANTY],
  "Elektronika › Audio (qulaqlıq, dinamik)": [txt("Marka"), txt("Model"), COLOR, WARRANTY],
  "Elektronika › Foto və video kameralar": [sel("Marka", ["Canon", "Nikon", "Sony", "Fujifilm", "Panasonic", "GoPro", "DJI"]), txt("Model"), WARRANTY],
  "Avtomobil ehtiyat hissələri › Təkər, şin və disklər": [txt("Ölçü", "məs. 205/55 R16"), sel("Mövsüm", ["Yay", "Qış", "Dörd fəsil"]), txt("Marka"), sel("Say", ["1", "2", "4"])],
  "Avtomobil ehtiyat hissələri › Akkumulyator": [sel("Tutum", ["45 Ah", "60 Ah", "75 Ah", "90 Ah", "100 Ah", "120 Ah+"]), txt("Marka")],
  "Geyim və aksesuar › Ayaqqabı": [sel("Ölçü", ["35", "36", "37", "38", "39", "40", "41", "42", "43", "44", "45", "46"]), sel("Kimin üçün", ["Qadın", "Kişi", "Uşaq"]), txt("Marka"), COLOR],
  "Ev və bağ › Mebel": [txt("Material"), txt("Ölçü", "en × uzunluq"), COLOR],
};

// Əsas kateqoriya üzrə.
const BY_MAIN: Record<string, SpecDef[]> = {
  "Nəqliyyat": VEHICLE,
  "Avtomobil ehtiyat hissələri": PART,
  "Elektronika": [txt("Marka"), txt("Model"), COLOR, WARRANTY],
  "Məişət texnikası": [sel("Marka", APPLIANCE_BRANDS), txt("Model"), COLOR, sel("Enerji sinfi", ["A+++", "A++", "A+", "A", "B"]), WARRANTY],
  "Geyim və aksesuar": [sel("Ölçü", ["XS", "S", "M", "L", "XL", "XXL", "3XL"]), sel("Kimin üçün", ["Qadın", "Kişi", "Uşaq"]), txt("Marka"), COLOR],
  "Ev və bağ": [txt("Material"), txt("Ölçü"), COLOR],
  "Tikinti və təmir": [txt("Marka"), txt("Ölçü / həcm"), txt("Miqdar", "məs. 50 kisə")],
  "Gözəllik və sağlamlıq": [txt("Marka"), txt("Həcm", "məs. 100 ml")],
  "Hobbi və idman": [txt("Marka"), txt("Ölçü")],
  "Dəftərxana və ofis ləvazimatı": [txt("Marka"), txt("Format / ölçü", "məs. A4"), COLOR],
  "Ərzaq və qida məhsulları": [txt("Miqdar", "məs. 20 kq"), txt("İstehsalçı")],
};

/** Seçilmiş kateqoriyaya uyğun tələb sahələri. */
export function getTenderSpecs(main: string, sub: string): SpecDef[] {
  const own = (sub && BY_SUB[`${main} › ${sub}`]) || BY_MAIN[main];
  if (own) return own;
  return getCategoryAttrs(main).map((a) => ({ label: a.label, type: a.type, options: a.options, suffix: a.suffix }));
}

/** Seçim siyahısı (model üçün — seçilmiş markadan asılı). */
export function specOptions(def: SpecDef, values: Record<string, string>): string[] {
  if (def.modelOf) return values[def.modelOf] ? getModels(values[def.modelOf]) : [];
  return def.options || [];
}

// ── Yazıdan kateqoriyanı təxmin et: «iphone 17» → Elektronika › Telefonlar ──
// Hərflər sadələşdirilir ki, «Uşaq», «usaq» və «IPHONE» eyni cür tanınsın.
const FOLD: Record<string, string> = { ə: "e", ı: "i", ö: "o", ü: "u", ş: "s", ç: "c", ğ: "g" };
const norm = (s: string) => s.toLocaleLowerCase("az").replace(/[əıöüşçğ]/g, (c) => FOLD[c]).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
// Sözün ƏVVƏLİ uyğun gəlirsə sayılır («telefonu», «maşınlar» da tutulsun).
const HINTS: [string[], string, string][] = [
  // Konkret ifadələr əvvəl gəlir: «saç qurutma maşını», «oyuncaq maşın» avtomobil sayılmasın.
  [["uşaq arabası", "uşaq çarpayı", "uşaq oturacağı", "beşik", "oyuncaq", "bez pampers", "pampers", "lego", "kukla"], "Uşaq aləmi", ""],
  [["saç", "ətir", "parfüm", "makiyaj", "pomada", "şampun", "dodaq boyası", "üz kremi", "vitamin", "üzqırxan"], "Gözəllik və sağlamlıq", ""],
  [["it yemi", "pişik yemi", "pişik qumu", "akvarium", "quş qəfəsi"], "Heyvanlar", ""],
  [["tikiş maşını", "qabyuyan", "mikrodalğalı", "blender", "ütü", "çaydanik", "mikser", "qəhvə maşını", "soba", "kombi"], "Məişət texnikası", ""],
  [["perforator", "drel", "şurupovyort", "bolqarka", "sement", "kafel", "laminat", "divar kağızı", "alçıpan", "divar boyası"], "Tikinti və təmir", ""],
  [["maşın yağı", "mühərrik yağı", "əyləc", "amortizator", "akkumlyator", "ehtiyat hissə"], "Avtomobil ehtiyat hissələri", ""],
  [["traktor", "gübrə", "toxum", "pestisid"], "Kənd təsərrüfatı", ""],
  [["kolbasa", "pendir", "düyü", "plov üçün", "un kisə", "şirniyyat", "tort"], "Ərzaq və qida məhsulları", ""],
  [["velosiped", "trenajor", "qantel", "gitara", "çadır", "futbol topu"], "Hobbi və idman", ""],
  [["köynək", "şalvar", "pencək", "palto", "gödəkçə", "kurtka", "çanta", "paltar dəsti"], "Geyim və aksesuar", ""],
  [["xalça", "pərdə", "döşək", "çarpayı", "yorğan", "qab dəsti", "çilçıraq"], "Ev və bağ", ""],
  [["iphone", "ayfon", "telefon", "smartfon", "galaxy", "redmi", "poco", "pixel"], "Elektronika", "Telefonlar"],
  [["ipad", "planşet", "planset", "tablet"], "Elektronika", "Planşetlər"],
  [["noutbuk", "notebook", "laptop", "macbook"], "Elektronika", "Noutbuklar"],
  [["televizor", "proyektor", "smart tv"], "Elektronika", "TV və proyektorlar"],
  [["playstation", "ps5", "ps4", "xbox", "nintendo"], "Elektronika", "Oyun konsolları"],
  [["qulaqlıq", "qulaqliq", "airpods", "dinamik", "kolonka"], "Elektronika", "Audio (qulaqlıq, dinamik)"],
  [["saat", "watch"], "Elektronika", "Smart saat və qurğular"],
  [["soyuducu"], "Məişət texnikası", "Soyuducular"],
  [["paltaryuyan"], "Məişət texnikası", "Paltaryuyan maşınlar"],
  [["kondisioner"], "Məişət texnikası", "Kondisioner və ventilyator"],
  [["tozsoran"], "Məişət texnikası", "Tozsoranlar"],
  [["şin", "təkər", "teker", "disk"], "Avtomobil ehtiyat hissələri", "Təkər, şin və disklər"],
  [["akkumulyator", "akumulyator"], "Avtomobil ehtiyat hissələri", "Akkumulyator"],
  [["maşın", "masin", "avtomobil", "sedan"], "Nəqliyyat", "Minik avtomobilləri"],
  [["motosiklet", "moped", "skuter"], "Nəqliyyat", "Motosiklet və mopedlər"],
  [["ayaqqabı", "ayaqqabi", "krossovka", "krasovka"], "Geyim və aksesuar", "Ayaqqabı"],
  [["divan", "kreslo", "şkaf", "skaf", "stol", "stul"], "Ev və bağ", "Mebel"],
  [["dəftər", "defter", "qələm", "qelem", "ruçka", "rucka"], "Dəftərxana və ofis ləvazimatı", ""],
];
export function guessCategory(title: string): { main: string; sub: string; brand?: string; model?: string } | null {
  const g = guessBase(title);
  if (!g?.brand) return g;
  // Avtomobil markası tanınıbsa, modeli də yazıdan tap («bmw x5» → X5).
  const padded = ` ${norm(title)} `;
  const model = getModels(g.brand).find((m) => padded.includes(` ${norm(m)} `));
  return { ...g, model };
}
function guessBase(title: string): { main: string; sub: string; brand?: string } | null {
  const t = norm(title);
  if (t.length < 3) return null;
  const padded = ` ${t} `;
  for (const [words, main, sub] of HINTS) {
    if (!words.some((w) => padded.includes(` ${norm(w)}`))) continue;
    const brand = /\b(iphone|ayfon|ipad|macbook|airpods)/.test(t) ? "Apple" : /\bgalaxy/.test(t) ? "Samsung" : /\b(redmi|poco)/.test(t) ? "Xiaomi"
      : [...PHONE_BRANDS, ...PC_BRANDS, ...TV_BRANDS, ...APPLIANCE_BRANDS, ...brandNames].find((b) => norm(b).length > 1 && padded.includes(` ${norm(b)} `));
    return { main, sub, brand };
  }
  const phone = PHONE_BRANDS.find((b) => padded.includes(` ${norm(b)} `));
  if (phone) return { main: "Elektronika", sub: "Telefonlar", brand: phone };
  const car = brandNames.find((b) => norm(b).length > 2 && padded.includes(` ${norm(b)} `));
  if (car) return { main: "Nəqliyyat", sub: "Minik avtomobilləri", brand: car };
  // Alt kateqoriya adının özü yazılıbsa (məs. «soyuducular», «planşet»).
  for (const c of CATEGORIES) for (const s of c.subs) {
    const key = norm(s.name).split(" ")[0];
    if (key.length >= 5 && padded.includes(` ${key.slice(0, Math.max(5, key.length - 3))}`)) return { main: c.name, sub: s.name };
  }
  return null;
}
