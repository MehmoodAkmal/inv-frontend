import { useState } from 'react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTrigger,
  Drawer,
  DrawerContent,
  DrawerTrigger,
  EmptyState,
  Input,
  MoneyInput,
  PageHeader,
  RowActions,
  PeriodPicker,
  SearchInput,
  Select,
  Skeleton,
  StatCard,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Tooltip,
  BranchPicker,
  getPeriod,
} from '../../design-system';
import { ColorSwatches, TypeScale } from './GalleryFoundations';
import GalleryForms from './GalleryForms';

const SAMPLE_BRANCHES = [
  { _id: 'b1', name: 'Main Bazaar', isActive: true, createdAt: '2024-01-01' },
  { _id: 'b2', name: 'Gulberg', isActive: true, createdAt: '2024-03-01' },
  { _id: 'b3', name: 'Saddar', isActive: true, createdAt: '2024-06-01' },
];

const BoxIcon = (
  <svg
    className="h-6 w-6"
    fill="none"
    viewBox="0 0 24 24"
    stroke="currentColor"
    strokeWidth={1.8}
    aria-hidden="true"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10"
    />
  </svg>
);

function Section({ title, children }) {
  return (
    <section className="mb-8">
      <h2 className="mb-3 border-b border-border pb-1 text-body font-semibold text-fg">{title}</h2>
      <div className="flex flex-col gap-4">{children}</div>
    </section>
  );
}

const Row = ({ children }) => <div className="flex flex-wrap items-center gap-3">{children}</div>;

export default function GallerySections() {
  const [amount, setAmount] = useState('1250');
  const [search, setSearch] = useState('');
  const [unit, setUnit] = useState('piece');
  const [period, setPeriod] = useState(() => getPeriod('quarter'));
  const [branch, setBranch] = useState('all');

  return (
    <div>
      <Section title="Colours">
        <ColorSwatches />
      </Section>

      <Section title="Type scale">
        <TypeScale />
      </Section>

      <Section title="Button">
        <Row>
          <Button>Save sale</Button>
          <Button variant="secondary">Cancel</Button>
          <Button variant="ghost">More</Button>
          <Button variant="danger">Delete</Button>
        </Row>
        <Row>
          <Button size="sm">Small</Button>
          <Button size="md">Medium</Button>
          <Button size="lg">Large</Button>
          <Button size="icon" variant="secondary" aria-label="Add">
            +
          </Button>
        </Row>
        <Row>
          <Button loading>Saving…</Button>
          <Button disabled>Disabled</Button>
          <Button variant="secondary" asChild>
            <a href="#gallery-link">As a link</a>
          </Button>
        </Row>
      </Section>

      <Section title="Inputs">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Customer name" placeholder="e.g. Ali Traders" />
          <Input label="Phone" hint="We send the receipt here" required />
          <Input label="Barcode" error="This barcode is already used" defaultValue="123" />
          <Input label="Disabled" disabled defaultValue="Can't change" />
          <MoneyInput
            label="Amount received"
            value={amount}
            onChange={setAmount}
            hint={`Value: "${amount}"`}
          />
          <MoneyInput label="Amount (USD)" currencySymbol="$" value="" onChange={() => {}} />
        </div>
        <SearchInput label="Search products" value={search} onChange={setSearch} />
      </Section>

      <Section title="Form fields and useForm">
        <GalleryForms />
      </Section>

      <Section title="Select">
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Unit"
            value={unit}
            onValueChange={setUnit}
            options={[
              { value: 'piece', label: 'Piece' },
              { value: 'kg', label: 'Kilogram' },
              { value: 'box', label: 'Box' },
              { value: 'dozen', label: 'Dozen', disabled: true },
            ]}
          />
          <Select
            label="With error"
            placeholder="Choose…"
            error="Please choose one"
            options={[{ value: 'a', label: 'A' }]}
          />
        </div>
      </Section>

      <Section title="PeriodPicker (financial year starts in July)">
        <PeriodPicker value={period} onChange={setPeriod} />
        <p className="money text-caption text-muted">
          {period.start.toDateString()} → {period.end.toDateString()}
        </p>
      </Section>

      <Section title="BranchPicker">
        <Row>
          <BranchPicker
            role="admin"
            branches={SAMPLE_BRANCHES}
            value={branch}
            onChange={setBranch}
          />
          <BranchPicker
            role="manager"
            branches={SAMPLE_BRANCHES}
            branchId="b2"
            branchName="Gulberg"
          />
        </Row>
      </Section>

      <Section title="PageHeader">
        <PageHeader
          title="Sales"
          description="Every sale in the chosen period."
          period={<PeriodPicker value={period} onChange={setPeriod} />}
          branch={
            <BranchPicker
              role="admin"
              branches={SAMPLE_BRANCHES}
              value={branch}
              onChange={setBranch}
            />
          }
          actions={<Button>New sale</Button>}
        />
      </Section>

      <Section title="StatCard">
        <div className="grid gap-4 sm:grid-cols-2">
          <StatCard label="Sales" value="Rs. 1,25,000" change={12.4} />
          <StatCard label="Expenses" value="Rs. 40,500" change={8.1} goodWhenUp={false} />
          <StatCard label="Customer owes" value="Rs. 18,200" change={-5.3} goodWhenUp={false} />
          <StatCard label="Profit" value="Rs. 0" change={0} />
          <StatCard label="Loading" loading />
          <StatCard label="No comparison" value="42" />
        </div>
      </Section>

      <Section title="RowActions (⋮ row menu)">
        <div className="divide-y divide-border rounded-lg border border-border bg-surface-raised">
          {[
            { name: 'Shop rent', amount: 'Rs 25,000', locked: false },
            { name: 'Electricity bill', amount: 'Rs 8,400', locked: true },
          ].map((row) => (
            <div key={row.name} className="flex items-center gap-3 px-3 py-1">
              <span className="min-w-0 flex-1 truncate text-body-sm">{row.name}</span>
              <span className="text-body-sm text-muted">{row.amount}</span>
              <RowActions
                name={row.name}
                actions={[
                  { id: 'view', label: 'View', icon: 'view', onSelect: () => {} },
                  { id: 'edit', label: 'Edit', icon: 'edit', onSelect: () => {} },
                  {
                    id: 'delete',
                    label: 'Delete',
                    icon: 'delete',
                    danger: true,
                    disabled: row.locked,
                    reason: row.locked ? 'This day is closed' : undefined,
                    onSelect: () => {},
                  },
                ]}
              />
            </div>
          ))}
        </div>
      </Section>

      <Section title="Badge">
        <Row>
          <Badge>Draft</Badge>
          <Badge variant="primary">New</Badge>
          <Badge variant="success">Paid</Badge>
          <Badge variant="warning">Low stock</Badge>
          <Badge variant="danger">Overdue</Badge>
          <Badge variant="info">Info</Badge>
        </Row>
      </Section>

      <Section title="Card">
        <Card>
          <CardHeader
            title="Today at Main Bazaar"
            description="Updated a minute ago"
            action={
              <Button variant="ghost" size="sm">
                View
              </Button>
            }
          />
          <CardBody className="text-body-sm text-muted">Card body text.</CardBody>
          <CardFooter>
            <Button variant="secondary" size="sm">
              Cancel
            </Button>
            <Button size="sm">Save</Button>
          </CardFooter>
        </Card>
      </Section>

      <Section title="EmptyState">
        <EmptyState
          icon={BoxIcon}
          title="No products yet"
          message="Add your first product so you can start selling."
          action={{ label: 'Add product', onClick: () => {} }}
        />
      </Section>

      <Section title="Dialog and Drawer">
        <Row>
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="secondary">Open dialog</Button>
            </DialogTrigger>
            <DialogContent title="Delete this product?" description="This can't be undone.">
              <p className="text-body-sm">Sales history for this product will be kept.</p>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="secondary">Keep it</Button>
                </DialogClose>
                <DialogClose asChild>
                  <Button variant="danger">Delete</Button>
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Drawer>
            <DrawerTrigger asChild>
              <Button variant="secondary">Open drawer</Button>
            </DrawerTrigger>
            <DrawerContent title="Filters">
              <div className="flex flex-col gap-4 p-4">
                <Input label="Customer" />
                <Button>Apply</Button>
              </div>
            </DrawerContent>
          </Drawer>
        </Row>
      </Section>

      <Section title="Tabs">
        <Tabs defaultValue="today">
          <TabsList aria-label="Sales period">
            <TabsTrigger value="today">Today</TabsTrigger>
            <TabsTrigger value="week">This week</TabsTrigger>
            <TabsTrigger value="month" disabled>
              Month (disabled)
            </TabsTrigger>
          </TabsList>
          <TabsContent value="today" className="text-body-sm">
            Today's sales.
          </TabsContent>
          <TabsContent value="week" className="text-body-sm">
            This week's sales.
          </TabsContent>
        </Tabs>
      </Section>

      <Section title="Tooltip">
        <Row>
          <Tooltip content="Money customers still have to pay you">
            <Button variant="secondary">Customer owes</Button>
          </Tooltip>
        </Row>
      </Section>

      <Section title="Skeleton">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </Section>
    </div>
  );
}
