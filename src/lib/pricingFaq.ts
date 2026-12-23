export const FAQ_GROUPS = [
  {
    id: 'plans',
    title: 'Plans and usage',
    items: [
      ['Which plan should I start with?', 'Use the calculator above with your monthly call minutes. If you need live emergency dispatch or warm transfer, start at Professional.'],
      ['How are minutes counted?', 'Call time is metered in whole minutes, with a partial minute rounded up.'],
      ['What happens if I go over my included minutes?', 'Extra minutes are charged at the overage rate shown for your plan: $0.25 on Starter, Professional and Business, and $0.20 on Enterprise.'],
      ['What is included in the trial plan?', '60 voice minutes, 1 seat, 1 location and 1 phone number, with emergency detection and an SMS alert to the owner.'],
      ['Can I run more than one location?', 'Business covers up to 3 locations. For more, talk to us about Enterprise.'],
    ],
  },
  {
    id: 'billing',
    title: 'Billing',
    items: [
      ['How does annual billing work?', 'You pay for ten months and get twelve. The page shows the monthly equivalent and the yearly total.'],
      ['Which currency will I be charged in?', 'Base prices are in US dollars. Other currencies on this page are estimates, and checkout shows the amount you will actually pay.'],
      ['Can I change plans later?', 'Yes, from your billing settings. You see the amount and the effective date before you confirm.'],
      ['Can I cancel?', 'Yes. You can cancel Starter, Professional and Business from your billing settings.'],
      ['Is there a setup fee?', 'Trial, Starter, Professional and Business have none. Enterprise onboarding starts at $2,500, on an annual contract.'],
    ],
  },
  {
    id: 'account',
    title: 'Security and support',
    items: [
      ['How is my data protected?', 'Calls are encrypted in transit and at rest. Enterprise adds single sign-on and audit logs.'],
      ['Who can see what inside my team?', 'Role-based team access is included from Business.'],
      ['What support do I get?', 'Community on Trial, email on Starter, priority on Professional, a dedicated Slack channel on Business and an account manager on Enterprise.'],
    ],
  },
] as const;
