import './homeStatement.css';

/**
 * Opening statement between the header and the sky hero: one paragraph, sans lead and serif continuation.
 * It starts invisible and fades in once (opacity only). Reduced-motion visitors see it immediately.
 * Deliberately a <div>, not a <p>: the site-wide reading rules would shrink a paragraph.
 * The page's single <h1> stays in <Hero />.
 */
export function HomeStatement() {
  return (
    <div className="vk-statement">
      <div className="vk-statement-text">
        <strong>AI that answers your calls and keeps your work moving.</strong>{' '}
        Vireek picks up, books the job and carries every detail from the first ring to the final payment, so your
        team can give its full attention to the people and the work right in front of them.
      </div>
    </div>
  );
}
