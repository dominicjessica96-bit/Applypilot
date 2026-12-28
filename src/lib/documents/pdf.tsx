import {
  Document,
  Page,
  StyleSheet,
  Text,
  View,
  renderToBuffer,
} from "@react-pdf/renderer";

import type { CoverLetter, TailoredResume } from "@/lib/generation/types";

import { contactLine, type ContactInfo } from "./types";

/**
 * Classic ATS PDF template.
 *
 * One column, no tables, no images, no absolute positioning. Text is real text
 * (not outlines), so it is selectable and passes PDF text extraction (checked
 * by `ats.ts` using unpdf).
 */

const styles = StyleSheet.create({
  page: {
    paddingVertical: 44,
    paddingHorizontal: 48,
    fontFamily: "Helvetica",
    fontSize: 10.5,
    lineHeight: 1.4,
    color: "#111111",
  },
  name: {
    fontFamily: "Helvetica-Bold",
    fontSize: 20,
    textAlign: "center",
    marginBottom: 4,
  },
  contact: {
    fontSize: 9.5,
    textAlign: "center",
    color: "#333333",
    marginBottom: 12,
  },
  headline: {
    fontFamily: "Helvetica-Bold",
    fontSize: 11.5,
    textAlign: "center",
    marginBottom: 12,
  },
  heading: {
    fontFamily: "Helvetica-Bold",
    fontSize: 11,
    textTransform: "uppercase",
    marginTop: 12,
    marginBottom: 4,
  },
  paragraph: {
    marginBottom: 6,
  },
  bulletRow: {
    flexDirection: "row",
    marginBottom: 3,
  },
  bulletGlyph: {
    width: 10,
  },
  bulletText: {
    flex: 1,
  },
  greeting: {
    marginTop: 8,
    marginBottom: 10,
  },
  letterParagraph: {
    marginBottom: 10,
  },
  closing: {
    marginTop: 2,
    marginBottom: 4,
  },
  signature: {
    fontFamily: "Helvetica-Bold",
    marginTop: 14,
  },
});

function Header({ contact }: { contact: ContactInfo }) {
  const line = contactLine(contact);

  return (
    <View>
      <Text style={styles.name}>{contact.fullName}</Text>
      {line ? <Text style={styles.contact}>{line}</Text> : null}
    </View>
  );
}

export function ResumePdfDocument({
  resume,
  contact,
}: {
  resume: TailoredResume;
  contact: ContactInfo;
}) {
  return (
    <Document
      title={`${contact.fullName} - Resume`}
      author={contact.fullName}
      creator="ApplyPilot"
      language="en"
    >
      <Page size="A4" style={styles.page}>
        <Header contact={contact} />
        <Text style={styles.headline}>{resume.headline.text}</Text>

        {resume.summary ? (
          <View>
            <Text style={styles.heading}>Professional Summary</Text>
            <Text style={styles.paragraph}>{resume.summary.text}</Text>
          </View>
        ) : null}

        {resume.sections.map((section, sectionIndex) => (
          <View key={`${sectionIndex}-${section.heading}`}>
            <Text style={styles.heading}>{section.heading}</Text>
            {section.items.map((item, itemIndex) => (
              <View
                key={`${sectionIndex}-${itemIndex}`}
                style={styles.bulletRow}
                wrap={false}
              >
                <Text style={styles.bulletGlyph}>-</Text>
                <Text style={styles.bulletText}>{item.text}</Text>
              </View>
            ))}
          </View>
        ))}

        {resume.skills.length > 0 ? (
          <View>
            <Text style={styles.heading}>Skills</Text>
            <Text style={styles.paragraph}>
              {resume.skills.map((skill) => skill.text).join(", ")}
            </Text>
          </View>
        ) : null}
      </Page>
    </Document>
  );
}

export function CoverLetterPdfDocument({
  letter,
  contact,
}: {
  letter: CoverLetter;
  contact: ContactInfo;
}) {
  return (
    <Document
      title={`${contact.fullName} - Cover Letter`}
      author={contact.fullName}
      creator="ApplyPilot"
      language="en"
    >
      <Page size="A4" style={styles.page}>
        <Header contact={contact} />
        <Text style={styles.greeting}>{letter.greeting}</Text>
        {letter.paragraphs.map((paragraph, index) => (
          <Text key={index} style={styles.letterParagraph}>
            {paragraph.text}
          </Text>
        ))}
        <Text style={styles.closing}>{letter.closing}</Text>
        <Text style={styles.signature}>{contact.fullName}</Text>
      </Page>
    </Document>
  );
}

export async function renderResumePdf(
  resume: TailoredResume,
  contact: ContactInfo,
): Promise<Buffer> {
  return renderToBuffer(
    <ResumePdfDocument resume={resume} contact={contact} />,
  );
}

export async function renderCoverLetterPdf(
  letter: CoverLetter,
  contact: ContactInfo,
): Promise<Buffer> {
  return renderToBuffer(
    <CoverLetterPdfDocument letter={letter} contact={contact} />,
  );
}
