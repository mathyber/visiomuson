import { Link } from 'react-router-dom';

export type LegalActionLink = {
  label: string;
  to: string;
};

export type LegalSectionTable = {
  head: readonly string[];
  rows: readonly (readonly string[])[];
};

export type LegalSection = {
  body?: string;
  list?: readonly string[];
  paragraphs?: readonly string[];
  table?: LegalSectionTable;
  title: string;
};

type LegalDocumentProps = {
  actions: readonly LegalActionLink[];
  intro: string;
  sections: readonly LegalSection[];
  title: string;
  updated: string;
};

export default function LegalDocument({
  actions,
  intro,
  sections,
  title,
  updated,
}: LegalDocumentProps) {
  return (
    <main className="privacy-page legal-page">
      <article className="legal-doc">
        <header className="legal-header">
          <h1>{title}</h1>
          <p className="legal-updated">{updated}</p>
          <p className="legal-intro">{intro}</p>
          <div className="legal-links">
            {actions.map((action) => (
              <Link key={action.to} to={action.to} className="legal-link">{action.label}</Link>
            ))}
          </div>
        </header>

        {sections.map((section) => (
          <section key={section.title} className="legal-section">
            <h2>{section.title}</h2>
            {section.body && <p>{section.body}</p>}
            {section.paragraphs?.map((paragraph, index) => (
              <p key={`${section.title}-p-${index + 1}`}>{paragraph}</p>
            ))}
            {section.list && (
              <ul>
                {section.list.map((item) => <li key={item}>{item}</li>)}
              </ul>
            )}
            {section.table && (
              <table>
                <thead>
                  <tr>
                    {section.table.head.map((headCell) => <th key={headCell}>{headCell}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {section.table.rows.map((row, rowIndex) => (
                    <tr key={`${section.title}-row-${rowIndex + 1}`}>
                      {row.map((cell, cellIndex) => (
                        <td key={`${section.title}-row-${rowIndex + 1}-cell-${cellIndex + 1}`}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        ))}
      </article>
    </main>
  );
}
