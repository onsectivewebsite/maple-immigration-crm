import { CaseType } from '@prisma/client';
import { CASE_TYPE_LABELS } from '../cases/checklist-templates';

const money = (cents: number): string =>
  (cents / 100).toLocaleString('en-CA', { style: 'currency', currency: 'CAD' });

/**
 * Default retainer body. Firms are expected to replace this with their own
 * reviewed wording (the `body` field is editable per retainer); it exists so the
 * pipeline works out of the box.
 */
export const buildRetainerBody = (input: {
  firmName: string;
  clientName: string;
  caseType: CaseType;
  feeCents: number;
}): string => `RETAINER AGREEMENT

Between: ${input.firmName} ("the Firm")
And: ${input.clientName} ("the Client")

1. Scope of services
The Firm will represent the Client in respect of a ${CASE_TYPE_LABELS[input.caseType]} matter before
Immigration, Refugees and Citizenship Canada, including preparation and submission of the
application, correspondence with the department, and follow-up until a decision is rendered.

2. Professional fees
Total professional fees: ${money(input.feeCents)} (plus applicable taxes). Government filing fees,
biometrics, medical examinations and translations are disbursements payable by the Client.

3. Client responsibilities
The Client will provide complete and truthful information and supply requested documents promptly.
Delays in providing documents may affect processing times and outcomes.

4. No guarantee of outcome
The Firm does not guarantee approval. Decisions rest solely with the responsible authorities.

5. Confidentiality and privacy
Client information is held in confidence and processed in accordance with PIPEDA and applicable
provincial privacy legislation. Records are stored in Canada.

6. Termination
Either party may terminate this agreement in writing. Fees for work performed to the date of
termination remain payable.

By signing electronically below, the Client acknowledges having read and accepted these terms.`;
