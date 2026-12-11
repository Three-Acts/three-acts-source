import { Fragment, type ReactNode } from "react";
import { cn } from "../../lib/class-names";
import { isSafeHref, parseArticleBody, type ArticleInline } from "@three-acts/sdk/content";

function renderInline(nodes: readonly ArticleInline[], keyPrefix: string): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;

    switch (node.type) {
      case "text":
        return <Fragment key={key}>{node.text}</Fragment>;
      case "br":
        return <br key={key} />;
      case "strong":
        return <strong key={key}>{renderInline(node.children, key)}</strong>;
      case "em":
        return <em key={key}>{renderInline(node.children, key)}</em>;
      case "code":
        return <code key={key}>{node.text}</code>;
      case "link":
        // Not navigable inside the CMS (a site path would resolve against the CMS); the
        // underline shows a link, and its destination is announced.
        return isSafeHref(node.href) ? (
          <span key={key} className="cms-prose-link">
            {renderInline(node.children, key)}
            <span className="sr-only"> (link to {node.href})</span>
          </span>
        ) : (
          <Fragment key={key}>{renderInline(node.children, key)}</Fragment>
        );
    }
  });
}

type HeadingTag = "h2" | "h3" | "h4" | "h5" | "h6";

/**
 * A stored body rendered through the shared AST (`@three-acts/sdk/content`) in
 * the CMS theme — the same structure the site's `Prose` renders and the
 * same typography as the editor. HTML in the body is always text.
 * `headingLevel` is the outline level of the body's `##` headings, so the
 * preview nests under the page's own headings. Callers load `./prose.css`.
 */
export function BodyContent({ body, className, empty, headingLevel = 2 }: { body: string; className?: string; empty?: ReactNode; headingLevel?: 2 | 3 | 4 | 5 }) {
  const blocks = parseArticleBody(body);
  const H2 = `h${headingLevel}` as HeadingTag;
  const H3 = `h${headingLevel + 1}` as HeadingTag;

  if (!blocks.length) {
    return empty ? <div className={cn("cms-prose text-cms-subtle", className)}>{empty}</div> : null;
  }

  return (
    <div className={cn("cms-prose", className)}>
      {blocks.map((block, blockIndex) => {
        const key = `b${blockIndex}`;
        switch (block.type) {
          case "h2":
            return <H2 className="cms-prose-h2" key={key}>{renderInline(block.children, key)}</H2>;
          case "h3":
            return <H3 className="cms-prose-h3" key={key}>{renderInline(block.children, key)}</H3>;
          case "ul":
          case "ol": {
            const List = block.type;
            return <List key={key}>{block.items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item, `${key}-${itemIndex}`)}</li>)}</List>;
          }
          case "quote":
            return <blockquote key={key}>{block.paragraphs.map((paragraph, paragraphIndex) => <p key={paragraphIndex}>{renderInline(paragraph, `${key}-${paragraphIndex}`)}</p>)}</blockquote>;
          case "p":
            return <p key={key}>{renderInline(block.children, key)}</p>;
        }
      })}
    </div>
  );
}
