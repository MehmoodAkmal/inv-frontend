import { useState } from 'react';
import {
  Button,
  Checkbox,
  DateInput,
  FormError,
  Input,
  MoneyInput,
  NativeSelect,
  NumberInput,
  PasswordInput,
  PhoneInput,
  RadioGroup,
  Switch,
  Textarea,
  todayKarachi,
} from '../../design-system';
import { compose, email, money, required, useForm, validateWith } from '../../forms';

const validate = validateWith({
  name: required(),
  email: email(),
  amount: compose(required(), money({ allowZero: false })),
});

/** Gallery: every form field, plus a tiny useForm demo (submit fails on purpose). */
export default function GalleryForms() {
  const [unit, setUnit] = useState('kg');
  const [qty, setQty] = useState('3');
  const [day, setDay] = useState(todayKarachi());
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [tick, setTick] = useState(false);
  const [on, setOn] = useState(true);
  const [paidBy, setPaidBy] = useState('cash');

  const { field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: { name: '', email: '', amount: '' },
    validate,
    onSubmit: async () => {
      const err = new Error('Network Error');
      err.isAxiosError = true;
      err.code = 'ERR_NETWORK';
      throw err;
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <NativeSelect
          label="Unit (NativeSelect)"
          value={unit}
          onChange={setUnit}
          options={[
            { value: 'kg', label: 'Kilogram' },
            { value: 'box', label: 'Box' },
          ]}
        />
        <NumberInput
          label="Quantity (NumberInput)"
          value={qty}
          onChange={setQty}
          min={1}
          max={99}
          rangeHint
        />
        <DateInput label="Date (DateInput)" value={day} onChange={setDay} max={todayKarachi()} />
        <PhoneInput label="Phone (PhoneInput)" value={phone} onChange={setPhone} />
        <PasswordInput label="Password (PasswordInput)" />
        <Textarea
          label="Note (Textarea)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={120}
          showCount
        />
        <Checkbox
          label="Pay in advance (Checkbox)"
          checked={tick}
          onChange={setTick}
          hint="Only when you pay before buying"
        />
        <Switch label="Active (Switch)" checked={on} onChange={setOn} />
        <RadioGroup
          label="Paid by (RadioGroup)"
          value={paidBy}
          onChange={setPaidBy}
          orientation="horizontal"
          options={[
            { value: 'cash', label: 'Cash' },
            { value: 'bank', label: 'Bank' },
          ]}
        />
        <FormError message="Could not reach the server. (FormError)" onRetry={() => {}} />
      </div>

      <form onSubmit={handleSubmit} noValidate className="flex max-w-md flex-col gap-4">
        <Input label="Name" required {...field('name')} />
        <Input label="Email" type="email" dir="ltr" {...field('email')} />
        <MoneyInput label="Amount" required currencySymbol="Rs." {...field('amount')} />
        <FormError ref={formErrorRef} message={formError} />
        <Button type="submit" loading={submitting}>
          Save (useForm demo)
        </Button>
      </form>
    </div>
  );
}
