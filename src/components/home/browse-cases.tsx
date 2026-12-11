import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";


const link =
  "rounded-sm text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Plain links from the home page into the archive: the weekly new-cases list,
 * the full case listing and one page per district. They are the crawl path:
 * every published case is a click or two from one of these pages.
 *
 * The districts are the 76 that published cases name, with the NES records'
 * own names, as "<slug>|<English>|<Nepali>" (compact: this is in the initial
 * bundle). A district with no cases yet would be a page
 * Google is asked to drop (EntityRelatedCases' noindex), so it is left out.
 * ponytail: a static list; refresh it when a case names a new district, or
 * swap in the hubs index once that route exists.
 */
const DISTRICTS = [
  "achham-np0769|Achham|अछाम",
  "arghakhanchi-np0550|Arghakhanchi|अर्घाखाँची",
  "baglung-np0443|Baglung|बागलुङ",
  "baitadi-np0774|Baitadi|बैतडी",
  "bajhang-np0767|Bajhang|बझाङ",
  "bajura-np0768|Bajura|बाजुरा",
  "banke-np0557|Banke|बाँके",
  "bara-np0233|Bara|बारा",
  "bardiya-np0558|Bardiya|बर्दिया",
  "bhaktapur-np0326|Bhaktapur|भक्तपुर",
  "bhojpur-np0110|Bhojpur|भोजपुर",
  "chitawan-np0335|Chitwan|चितवन",
  "dadeldhura-np0773|Dadeldhura|डँडेलधुरा",
  "dailekh-np0661|Dailekh|दैलेख",
  "dang-np0556|Dang|दाङ",
  "darchula-np0775|Darchula|दार्चुला",
  "dhading-np0330|Dhading|धादिङ",
  "dhankuta-np0107|Dhankuta|धनकुटा",
  "dhanusa-np0217|Dhanusha|धनुषा",
  "dolakha-np0322|Dolakha|दोलखा",
  "dolpa-np0662|Dolpa|डोल्पा",
  "doti-np0770|Doti|डोटी",
  "gorkha-np0436|Gorkha|गोरखा",
  "gulmi-np0551|Gulmi|गुल्मी",
  "humla-np0666|Humla|हुम्ला",
  "ilam-np0103|Ilam|इलाम",
  "jajarkot-np0660|Jajarkot|जाजरकोट",
  "jhapa-np0104|Jhapa|झापा",
  "jumla-np0663|Jumla|जुम्ला",
  "kailali-np0771|Kailali|कैलाली",
  "kalikot-np0664|Kalikot|कालिकोट",
  "kanchanpur-np0772|Kanchanpur|कञ्चनपुर",
  "kapilbastu-np0549|Kapilvastu|कपिलवस्तु",
  "kaski-np0439|Kaski|कास्की",
  "kathmandu-np0327|Kathmandu|काठमाडौँ",
  "kavrepalanchok-np0324|Kavrepalanchok|काभ्रेपलाञ्चोक",
  "khotang-np0112|Khotang|खोटाङ",
  "lalitpur-np0325|Lalitpur|ललितपुर",
  "lamjung-np0437|Lamjung|लमजुङ",
  "mahottari-np0218|Mahottari|महोत्तरी",
  "makwanpur-np0331|Makwanpur|मकवानपुर",
  "manang-np0438|Manang|मनाङ",
  "morang-np0105|Morang|मोरङ",
  "mugu-np0665|Mugu|मुगु",
  "myagdi-np0444|Myagdi|म्याग्दी",
  "nawalparasi-east-np0447|Nawalparasi East|नवलपरासी (बर्दघाट सुस्तापूर्व)",
  "nawalparasi-west-np0547|Nawalparasi West|नवलपरासी",
  "nuwakot-np0328|Nuwakot|नुवाकोट",
  "okhaldhunga-np0113|Okhaldhunga|ओखलढुङ्गा",
  "palpa-np0546|Palpa|पाल्पा",
  "panchthar-np0102|Panchthar|पाँचथर",
  "parbat-np0442|Parbat|पर्वत",
  "parsa-np0234|Parsa|पर्सा",
  "pyuthan-np0555|Pyuthan|प्यूठान",
  "ramechhap-np0321|Ramechhap|रामेछाप",
  "rasuwa-np0329|Rasuwa|रसुवा",
  "rautahat-np0232|Rautahat|रौतहट",
  "rolpa-np0554|Rolpa|रोल्पा",
  "rukum-east-np0552|Rukum East|रुकुम पूर्व",
  "rukum-west-np0652|Rukum West|रुकुम (पश्चिम)",
  "rupandehi-np0548|Rupandehi|रुपन्देही",
  "salyan-np0653|Salyan|सल्यान",
  "sankhuwasabha-np0109|Sankhuwasabha|संखुवासभा",
  "saptari-np0215|Saptari|सप्तरी",
  "sarlahi-np0219|Sarlahi|सर्लाही",
  "sindhuli-np0320|Sindhuli|सिन्धुली",
  "sindhupalchok-np0323|Sindhupalchok|सिन्धुपाल्चोक",
  "siraha-np0216|Siraha|सिरहा",
  "solukhumbu-np0111|Solukhumbu|सोलुखुम्बु",
  "sunsari-np0106|Sunsari|सुनसरी",
  "surkhet-np0659|Surkhet|सुर्खेत",
  "syangja-np0441|Syangja|स्याङजा",
  "tanahu-np0440|Tanahun|तनहुँ",
  "taplejung-np0101|Taplejung|ताप्लेजुङ",
  "terhathum-np0108|Terhathum|तेह्रथुम",
  "udayapur-np0114|Udayapur|उदयपुर",
].map((row) => {
  const [slug, en, ne] = row.split("|");
  return { tail: `location/district/${slug}`, en, ne };
});

export function BrowseCases() {
  const { t, i18n } = useTranslation();
  const ne = i18n.language === "ne";
  const districts = DISTRICTS.slice().sort((a, b) => (ne ? a.ne.localeCompare(b.ne, "ne") : a.en.localeCompare(b.en)));

  return (
    <section aria-labelledby="browse-cases-heading" className="py-12 md:py-16">
      <div className="layout-container">
        <h2 id="browse-cases-heading" className="font-home-section-title text-primary">
          {t("home.browse.heading")}
        </h2>
        <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-lg">
          <li>
            <Link to="/new-cases/" className={link}>
              {t("home.browse.newCases")}
            </Link>
          </li>
          <li>
            <Link to="/search/?type=case" className={link}>
              {t("home.browse.allCases")}
            </Link>
          </li>
        </ul>
        <h3 className="mt-8 text-base text-muted-foreground">{t("home.browse.byDistrict")}</h3>
        <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[15px] sm:grid-cols-4 lg:grid-cols-6">
          {districts.map((d) => (
            <li key={d.tail}>
              <Link to={`/entity/${d.tail}/`} className={link}>
                {ne ? d.ne : d.en}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
