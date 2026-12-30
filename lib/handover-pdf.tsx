import type { ComponentProps } from "react";
import { Document, Page, View, Text as PdfText, Image as PdfImage, Svg, Path, StyleSheet } from "@react-pdf/renderer";

/**
 * BASTP in the wording PT MDA already signs with its customers (BASTP 011 Waskita, 060 Dinas LH). The letter stays in
 * Indonesian because the customer signs it as an official report. PIHAK PERTAMA is the one that did the work.
 * The letterhead (logo, address, corner ornament) follows the Word file those letters were written in.
 */
const styles = StyleSheet.create({
  page: { paddingTop: 86, paddingBottom: 56, paddingHorizontal: 54, fontSize: 10.5, lineHeight: 1.5, fontFamily: "Helvetica", color: "#000000" },
  logo: { position: "absolute", top: 21, left: 54, width: 101, height: 34.5, objectFit: "contain", objectPosition: "left" },
  pin: { position: "absolute", top: 23, left: 281, width: 9, height: 13 },
  address: { position: "absolute", top: 22, left: 296, width: 185, fontSize: 8.5, lineHeight: 1.35, color: "#2d2c2b" },
  corner: { position: "absolute", top: -9.7, left: 486.4, width: 114.4, height: 147 },
  title: { fontSize: 13, fontFamily: "Helvetica-Bold", textAlign: "center", textDecoration: "underline" },
  number: { textAlign: "center", marginTop: 4, marginBottom: 18 },
  paragraph: { marginBottom: 8, textAlign: "justify" },
  party: { marginBottom: 4 },
  row: { flexDirection: "row" },
  label: { width: 62 },
  colon: { width: 10 },
  grow: { flex: 1 },
  and: { textAlign: "center", marginVertical: 4 },
  point: { width: 18 },
  works: { marginLeft: 18, marginBottom: 6 },
  signs: { flexDirection: "row", justifyContent: "space-between", marginTop: 20 },
  sign: { width: "46%", textAlign: "center" },
  space: { height: 72 },
  bold: { fontFamily: "Helvetica-Bold" },
  signer: { fontFamily: "Helvetica-Bold", textDecoration: "underline" },
  // Placed from the top: react-pdf drops page numbers placed from the bottom when a line height is set.
  footer: { position: "absolute", top: 804, left: 54, fontSize: 8, color: "#3f3f3f" },
});

/** The built-in hyphenation follows English and breaks Indonesian words in the wrong place, so words stay whole. */
const whole = (word: string) => [word];
const Text = (props: ComponentProps<typeof PdfText>) => <PdfText hyphenationCallback={whole} {...props} />;

interface Party {
  name: string;
  address: string;
  signer: string | null;
  title: string | null;
}

export interface HandoverPdfData {
  letterhead: { logo: string | null; address: string[] };
  number: string;
  date: Date;
  place: string;
  works: string[];
  poNumber: string;
  poDate: Date;
  spmkNumber: string | null;
  spmkDate: Date | null;
  /** Billed in parts, so the BASTP opens the final part of the payment instead of all of it. */
  staged: boolean;
  first: Party;
  second: Party;
}

const long = (d: Date, weekday = false) => new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "long", year: "numeric", ...(weekday ? { weekday: "long" } : {}) }).format(d);
const letter = (i: number) => (i < 26 ? String.fromCharCode(97 + i) : String(i + 1));

function Letterhead({ logo, address }: HandoverPdfData["letterhead"]) {
  return (
    <View fixed style={{ position: "absolute", top: 0, left: 0, right: 0, height: 140 }}>
      {logo ? <PdfImage style={styles.logo} src={logo} /> : null}
      <Svg style={styles.pin} viewBox="0 0 18 26"><Path fill="#ed2027" d="M9 0 C4 0 0 4 0 9 C0 15 9 26 9 26 C9 26 18 15 18 9 C18 4 14 0 9 0 Z M9 5.5 A3.5 3.5 0 0 1 9 12.5 A3.5 3.5 0 0 1 9 5.5 Z" fillRule="evenodd" /></Svg>
      <Text style={styles.address}>{address.join("\n")}</Text>
      <Svg style={styles.corner} viewBox="0 0 441 564">
        <Path fill="#ed1f26" d="M125 5 H441 V564 H428 Q418 563 412 556 L7 150 Q-3 136 7 123 Z" />
        <Path fill="#d92429" d="M232 5 H441 V476 L112 147 Q102 135 110 127 Z" />
        <Path fill="#ffffff" d="M335 23 H441 V349 L236 144 Q226 132 234 124 Z" />
        <Path fill="#2d2c2b" d="M422 0 H441 V282 L301 142 Q290 132 299 124 Z" />
      </Svg>
    </View>
  );
}

function PartyBlock({ party, called }: { party: Party; called: string }) {
  const rows = [["Nama", party.name], ["Alamat", party.address || "-"]];
  return (
    <View style={styles.party} wrap={false}>
      {rows.map(([label, value]) => (
        <View key={label} style={styles.row}><Text style={styles.label}>{label}</Text><Text style={styles.colon}>:</Text><Text style={styles.grow}>{value}</Text></View>
      ))}
      <Text>selanjutnya disebut sebagai <Text style={styles.bold}>{called}</Text></Text>
    </View>
  );
}

function Signature({ party, called }: { party: Party; called: string }) {
  return (
    <View style={styles.sign}>
      <Text style={styles.bold}>{called}</Text>
      <Text style={styles.bold}>{party.name}</Text>
      <View style={styles.space} />
      <Text style={party.signer ? styles.signer : styles.bold}>{party.signer || "(..............................................)"}</Text>
      {party.title ? <Text>{party.title}</Text> : null}
    </View>
  );
}

export function HandoverPdfDocument({ data }: { data: HandoverPdfData }) {
  const spmk = data.spmkNumber ? ` dan Surat Perintah Mulai Kerja (SPMK) nomor ${data.spmkNumber}${data.spmkDate ? ` tanggal ${long(data.spmkDate)}` : ""}` : "";
  return (
    <Document title={`BASTP ${data.number}`}>
      <Page size="A4" style={styles.page}>
        <Letterhead {...data.letterhead} />
        <Text style={styles.title}>BERITA ACARA SERAH TERIMA HASIL PEKERJAAN</Text>
        <Text style={styles.number}>Nomor: {data.number}</Text>
        <Text style={styles.paragraph}>Pada hari {long(data.date, true)}, telah dilakukan serah terima hasil pekerjaan dari {data.first.name} kepada {data.second.name} sebagai berikut:</Text>
        <PartyBlock party={data.first} called="PIHAK PERTAMA" />
        <Text style={styles.and}>DAN</Text>
        <PartyBlock party={data.second} called="PIHAK KEDUA" />
        <Text style={[styles.paragraph, { marginTop: 8 }]}>PIHAK PERTAMA dan PIHAK KEDUA secara bersama-sama disebut &quot;PARA PIHAK&quot;, dengan ini menyatakan:</Text>
        <View style={styles.row}>
          <Text style={styles.point}>1.</Text>
          <Text style={[styles.grow, { textAlign: "justify" }]}>PIHAK PERTAMA telah menyelesaikan dan menyerahkan kepada PIHAK KEDUA, dan PIHAK KEDUA telah menerima dengan baik, hasil pekerjaan sesuai Purchase Order nomor {data.poNumber} tanggal {long(data.poDate)}{spmk}, dengan rincian:</Text>
        </View>
        <View style={styles.works}>
          {data.works.map((work, i) => <View key={i} style={styles.row} wrap={false}><Text style={styles.point}>{letter(i)}.</Text><Text style={styles.grow}>{work}</Text></View>)}
        </View>
        <View style={[styles.row, { marginBottom: 8 }]} wrap={false}>
          <Text style={styles.point}>2.</Text>
          <Text style={[styles.grow, { textAlign: "justify" }]}>Atas dasar prestasi pekerjaan yang telah diselesaikan tersebut, maka PIHAK PERTAMA berhak menerima {data.staged ? "pelunasan pembayaran sesuai Purchase Order" : "pembayaran sebesar 100% (seratus persen)"}.</Text>
        </View>
        <View wrap={false}>
          <Text style={styles.paragraph}>Demikian Berita Acara Serah Terima Hasil Pekerjaan ini dibuat dan ditandatangani di {data.place} pada tanggal tersebut di atas untuk dipergunakan seperlunya.</Text>
          <View style={styles.signs}>
            <Signature party={data.first} called="PIHAK PERTAMA" />
            <Signature party={data.second} called="PIHAK KEDUA" />
          </View>
        </View>
        <PdfText style={styles.footer} fixed render={({ pageNumber, totalPages }) => (totalPages > 1 ? `${data.number}, halaman ${pageNumber} dari ${totalPages}` : data.number)} />
      </Page>
    </Document>
  );
}
