import { useEffect, useMemo, useState } from "react";
import type { CmsCollectionSummary, CmsRecord, CmsRecordValue } from "../../cms/types";
import { useCmsBackend } from "../../cms/backend-context";
import { describeCmsError } from "../../cms/errors";
import { invalidateReferenceLabels } from "../../hooks/use-reference-labels";
import { ImportFailedError, type ListImportOptions } from "../../workspace/record-list";
import { ImportScreen } from "./import-screen";
import { planCategories, productImport, productRows, storeCurrency, submissionImport, submissionRows } from "./area-imports";

type Rows = Array<Record<string, CmsRecordValue>>;

type CollectionImportProps = {
  collection: CmsCollectionSummary;
  /** Forms: the open form, which every imported submission belongs to. */
  form: { value: string; label: string } | null;
  importRecords: (rows: Rows, options?: ListImportOptions) => Promise<void>;
  onClose: () => void;
};

const CATEGORIES = "product-categories";

/**
 * The import screen in a collection's list: the CMS default, or the area's
 * own setup for Products (categories by name, created when missing) and for a
 * form's submissions (into that form, keeping their dates).
 */
export function CollectionImport({ collection, form, importRecords, onClose }: CollectionImportProps) {
  if (collection.id === "products") return <ProductImport collection={collection} importRecords={importRecords} onClose={onClose} />;

  if (collection.id === "form-submissions" && collection.importable) {
    const setup = submissionImport(form?.label, form?.value);
    return (
      <ImportScreen
        checkRow={setup.checkRow}
        collection={collection}
        fieldCopy={setup.fieldCopy}
        fieldKeys={setup.fieldKeys}
        intro={setup.intro}
        noun={setup.noun}
        onClose={onClose}
        onImport={(rows) => importRecords(form ? submissionRows(rows, form.value) : rows, { notice: setup.notice })}
        title={setup.title}
      />
    );
  }

  return <ImportScreen collection={collection} onClose={onClose} onImport={(rows) => importRecords(rows)} />;
}

/**
 * Products: drafts in the store's currency, with a slug from the name,
 * categories matched by name (missing ones created first, and removed again
 * if the products can't be imported) and linked images fetched into Assets.
 */
function ProductImport({ collection, importRecords, onClose }: Omit<CollectionImportProps, "form">) {
  const { data } = useCmsBackend();
  const [products, setProducts] = useState<CmsRecord[] | undefined>(undefined);
  useEffect(() => {
    let current = true;
    data.listRecords(collection.id).then(({ records }) => { if (current) setProducts(records); }).catch(() => undefined);
    return () => { current = false; };
  }, [collection.id, data]);
  const currency = useMemo(() => storeCurrency(products ?? []), [products]);
  const setup = useMemo(() => productImport(currency), [currency]);

  const importProducts = async (rows: Rows) => {
    // The store's currency and the slugs in use come from the product list, so it must have loaded.
    let existing = products;
    if (!existing) {
      try {
        existing = (await data.listRecords(collection.id)).records;
        setProducts(existing);
      } catch (error) {
        throw new Error(`Products couldn’t be loaded, so the import can’t tell the store’s currency. ${describeCmsError(error)}`);
      }
    }
    let created: CmsRecord[] = [];
    let planned = rows;
    try {
      const { records: categories } = await data.listRecords(CATEGORIES);
      const plan = planCategories(rows, categories);
      planned = plan.rows;
      if (plan.create.length) {
        created = await data.importRecords(CATEGORIES, plan.create.map(({ name, slug }) => ({ name, slug })));
        // The product list names categories from a cache; the new ones are in it from now on.
        invalidateReferenceLabels(CATEGORIES);
      }
    } catch (error) {
      throw new Error(`The new categories couldn’t be created. ${describeCmsError(error)}`);
    }
    try {
      const slugs = existing.map((product) => String(product.values.slug ?? ""));
      await importRecords(productRows(planned, storeCurrency(existing), slugs), { downloadImages: true, notice: (imported) => setup.notice(imported, created.length) });
    } catch (error) {
      // Refused, so nothing was imported and the categories made for it go too. Without an answer the
      // products may be saved and point at them, so they stay.
      if (error instanceof ImportFailedError && error.refused) {
        await Promise.allSettled(created.map((category) => data.deleteRecord(CATEGORIES, category.id)));
        if (created.length) invalidateReferenceLabels(CATEGORIES);
      }
      throw error;
    }
  };

  return (
    <ImportScreen
      collection={collection}
      createReferences={setup.createReferences}
      existing={products}
      fieldCopy={setup.fieldCopy}
      fieldKeys={setup.fieldKeys}
      imageLinks={setup.imageLinks}
      intro={setup.intro}
      noun={setup.noun}
      onClose={onClose}
      onImport={importProducts}
    />
  );
}
