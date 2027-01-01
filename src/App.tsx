import { CustomDomainGate } from '@/components/CustomDomainGate';
import { StaffConsoleHandoff } from '@/components/StaffConsoleHandoff';
import { PortalHostGate } from '@/components/PortalHostGate';
import { SupportHostGate } from '@/components/support-host/SupportHostGate';
import { TrustHostGate } from '@/components/TrustHostGate';
import { IntegrationsHostGate } from '@/components/IntegrationsHostGate';
import { CareersHostGate } from '@/components/CareersHostGate';
import { MarketplaceHostGate } from '@/components/MarketplaceHostGate';
import { AcademyHostGate } from '@/components/AcademyHostGate';
import { SandboxHostGate } from '@/components/SandboxHostGate';
import { PartnersHostGate } from '@/components/PartnersHostGate';
import { SitesHostGate } from '@/components/SitesHostGate';
import { PayHostGate } from '@/components/PayHostGate';
import { CommunityHostGate } from '@/components/CommunityHostGate';
import { PlanFeatureGate } from '@/components/PlanFeatureGate';
import { PdfBrandSync } from '@/components/PdfBrandSync';
import { GrowthAttributionSync } from '@/components/GrowthAttributionSync';
import { Suspense } from 'react';
import { routeLazy as lazy } from '@/lib/routeLazy';
import { RouteFallback } from '@/components/loading/RouteFallback';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { DashboardShellSwitch, shouldHostDashboardShell } from '@/components/DashboardShellSwitch';
import { LEGACY_ONBOARDING_REDIRECTS } from '@/lib/onboardingRoutes';
import { HomePage } from '@/pages/HomePage';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { StaffRoute } from '@/components/StaffRoute';
import { RouteGovernance } from '@/components/RouteGovernance';
import { SupplierRoute } from '@/components/SupplierRoute';
import { UpdatePrompt } from '@/components/system/UpdatePrompt';
import { NetworkStatusStrip } from '@/components/system/NetworkStatusStrip';
import { RouteTitle } from '@/components/brand/RouteTitle';
import { TechnicianRoute } from '@/components/TechnicianRoute';
import { PartnerRoute } from '@/components/PartnerRoute';
import { AriaLiveRegion } from '@/lib/a11y/announcer';
import { HomeTargetGate } from '@/pages/home/HomeTargetGate';
import { QualificationGate } from '@/components/auth/QualificationGate';
import { GoogleOneTap } from '@/components/auth/GoogleOneTap';
import { HostGate } from '@/components/system/HostGate';
import { PlanStepGate } from '@/components/onboarding/PlanStepGate';
import { RouteProgressSignal } from '@/components/nav/RouteProgress';

// Performance pass: only the landing page (the route almost every first-time
// visitor lands on) ships eagerly in the main bundle. Every other route —
// marketing pages, auth flows, and the entire authenticated dashboard — is
// code-split behind React.lazy so the initial JS payload (and therefore LCP)
// stays small regardless of how large the app grows. Named exports are kept
// consistent across pages specifically so this mapping stays mechanical.
// Suspense fallback used by routes below.
const PageLoader = RouteFallback;

const MarketingPage = lazy(() => import('@/pages/MarketingPage'));
const InstallCloseoutPage = lazy(() => import('@/pages/InstallCloseoutPage'));
const ContentCalendarPage = lazy(() => import('@/pages/ContentCalendarPage'));
const MarketingCreativeStudioPage = lazy(() => import('@/pages/MarketingCreativeStudioPage'));
const LifecycleTouchesPage = lazy(() => import('@/pages/LifecycleTouchesPage'));
const AudiencesPage = lazy(() => import('@/pages/AudiencesPage'));
const EmailCampaignsPage = lazy(() => import('@/pages/EmailCampaignsPage'));
const EmailUnsubscribePage = lazy(() => import('@/pages/EmailUnsubscribePage'));
const CampaignDetailPage = lazy(() => import('@/pages/CampaignDetailPage').then((m) => ({ default: m.CampaignDetailPage })));
const LoginPage = lazy(() => import('@/pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const ForgotPasswordPage = lazy(() => import('@/pages/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })));
const VerifyEmailPage = lazy(() => import('@/pages/VerifyEmailPage').then((m) => ({ default: m.VerifyEmailPage })));
const ResetPasswordPage = lazy(() => import('@/pages/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })));
const MfaChallengePage = lazy(() => import('@/pages/MfaChallengePage').then((m) => ({ default: m.MfaChallengePage })));
const SignupPage = lazy(() => import('@/pages/SignupPage').then((m) => ({ default: m.SignupPage })));
const OnboardingWizard = lazy(() => import('@/pages/onboarding/OnboardingWizard').then((m) => ({ default: m.OnboardingWizard })));
const WelcomeQualifyPage = lazy(() => import('@/pages/WelcomeQualifyPage').then((m) => ({ default: m.WelcomeQualifyPage })));
const SarahKnowledgePage = lazy(() => import('@/pages/SarahKnowledgePage').then((m) => ({ default: m.SarahKnowledgePage })));
const SarahStudioSpecPage = lazy(() => import('@/pages/SarahStudioSpecPage').then((m) => ({ default: m.SarahStudioSpecPage })));
const OnboardingPage = lazy(() => import('@/pages/OnboardingPage').then((m) => ({ default: m.OnboardingPage })));
const DashboardPage = lazy(() => import('@/pages/OverviewSwitchPage').then((m) => ({ default: m.OverviewSwitchPage })));
const OnboardingConciergePage = lazy(() => import('@/pages/OnboardingConciergePage').then((m) => ({ default: m.OnboardingConciergePage })));
const OnboardingGuidePage = lazy(() => import('@/pages/OnboardingGuidePage').then((m) => ({ default: m.OnboardingGuidePage })));
const AcademyPage = lazy(() => import('@/pages/AcademyPage').then((m) => ({ default: m.AcademyPage })));
const AcademyHubPage = lazy(() => import('@/pages/AcademyHubPage').then((m) => ({ default: m.AcademyHubPage })));
const AcademyCertificatePage = lazy(() => import('@/pages/AcademyCertificatePage').then((m) => ({ default: m.AcademyCertificatePage })));
const CommunityPage = lazy(() => import('@/pages/CommunityPage').then((m) => ({ default: m.CommunityPage })));
const CommunityForumPage = lazy(() => import('@/pages/CommunityForumPage').then((m) => ({ default: m.CommunityForumPage })));
const CommunityThreadPage = lazy(() => import('@/pages/CommunityThreadPage').then((m) => ({ default: m.CommunityThreadPage })));
const AmbassadorPage = lazy(() => import('@/pages/AmbassadorPage').then((m) => ({ default: m.AmbassadorPage })));
const SupportInboxPage = lazy(() => import('@/pages/SupportInboxPage').then((m) => ({ default: m.SupportInboxPage })));
const StaffCustomerHealthPage = lazy(() => import('@/pages/StaffCustomerHealthPage').then((m) => ({ default: m.StaffCustomerHealthPage })));
const StaffChurnRiskPage = lazy(() => import('@/pages/StaffChurnRiskPage').then((m) => ({ default: m.StaffChurnRiskPage })));
const PricingPage = lazy(() => import('@/pages/PricingPage').then((m) => ({ default: m.PricingPage })));
const DashboardHome = lazy(() => import('@/pages/DashboardHome').then((m) => ({ default: m.DashboardHome })));
const SupportTicketsPage = lazy(() => import('@/pages/SupportTicketsPage').then((m) => ({ default: m.SupportTicketsPage })));
const GettingStartedPage = lazy(() => import('@/pages/GettingStartedPage').then((m) => ({ default: m.GettingStartedPage })));
const ActivationScorecardPage = lazy(() => import('@/pages/ActivationScorecardPage').then((m) => ({ default: m.ActivationScorecardPage })));
const SuccessCenterPage = lazy(() => import('@/pages/SuccessCenterPage').then((m) => ({ default: m.SuccessCenterPage })));
const PropertyIntelligencePage = lazy(() => import('@/pages/PropertyIntelligencePage').then((m) => ({ default: m.PropertyIntelligencePage })));
const ProcurementPage = lazy(() => import('@/pages/ProcurementPage').then((m) => ({ default: m.ProcurementPage })));
const CallsPage = lazy(() => import('@/pages/CallsPage').then((m) => ({ default: m.CallsPage })));
const CustomersPage = lazy(() => import('@/pages/CustomersPage').then((m) => ({ default: m.CustomersPage })));
const CallDetailPage = lazy(() => import('@/pages/CallDetailPage').then((m) => ({ default: m.CallDetailPage })));
const CallReviewPage = lazy(() => import('@/pages/CallReviewPage').then((m) => ({ default: m.CallReviewPage })));
const UnifiedInboxPage = lazy(() => import('@/pages/UnifiedInboxPage').then((m) => ({ default: m.UnifiedInboxPage })));
const RichMessagingSettingsPage = lazy(() => import('@/pages/RichMessagingSettingsPage').then((m) => ({ default: m.RichMessagingSettingsPage })));
const SettingsHubPage = lazy(() => import('@/pages/SettingsHubPage').then((m) => ({ default: m.SettingsHubPage })));
const MessagingChannelsSettingsPage = lazy(() => import('@/pages/MessagingChannelsSettingsPage').then((m) => ({ default: m.MessagingChannelsSettingsPage })));
const GoalOrchestratorPage = lazy(() => import('@/pages/GoalOrchestratorPage').then((m) => ({ default: m.GoalOrchestratorPage })));
const VoicemailsPage = lazy(() => import('@/pages/VoicemailsPage').then((m) => ({ default: m.VoicemailsPage })));
const LeadsPage = lazy(() => import('@/pages/LeadsPage').then((m) => ({ default: m.LeadsPage })));
const GrowthAnalyticsPage = lazy(() => import('@/pages/admin/GrowthAnalyticsPage').then((m) => ({ default: m.GrowthAnalyticsPage })));
const LeadDetailPage = lazy(() => import('@/pages/LeadDetailPage').then((m) => ({ default: m.LeadDetailPage })));
const CustomerIntelligencePage = lazy(() => import('@/pages/CustomerIntelligencePage').then((m) => ({ default: m.CustomerIntelligencePage })));
const TradePlaybooksPage = lazy(() => import('@/pages/TradePlaybooksPage').then((m) => ({ default: m.TradePlaybooksPage })));
const PlaybooksPage = lazy(() => import('@/pages/PlaybooksPage').then((m) => ({ default: m.PlaybooksPage })));
const OrgKnowledgePage = lazy(() => import('@/pages/OrgKnowledgePage').then((m) => ({ default: m.OrgKnowledgePage })));
const PlaybookLibraryPage = lazy(() => import('@/pages/PlaybookLibraryPage').then((m) => ({ default: m.PlaybookLibraryPage })));
const AgentGovernancePage = lazy(() => import('@/pages/AgentGovernancePage').then((m) => ({ default: m.AgentGovernancePage })));
const AgentActionsPage = lazy(() => import('@/pages/AgentActionsPage').then((m) => ({ default: m.AgentActionsPage })));
const AiControlRoomRoute = lazy(() => import('@/pages/AiControlRoomRoute').then((m) => ({ default: m.AiControlRoomRoute })));
const AgentCompanyPage = lazy(() => import('@/pages/AgentCompanyPage').then((m) => ({ default: m.AgentCompanyPage })));
const AgentNetworkPage = lazy(() => import('@/pages/AgentNetworkPage').then((m) => ({ default: m.AgentNetworkPage })));
const OAuthAuthorizePage = lazy(() => import('@/pages/OAuthAuthorizePage').then((m) => ({ default: m.OAuthAuthorizePage })));
const EvaluationPlanePage = lazy(() => import('@/pages/EvaluationPlanePage').then((m) => ({ default: m.EvaluationPlanePage })));
const AgentMarketplacePage = lazy(() => import('@/pages/AgentMarketplacePage').then((m) => ({ default: m.AgentMarketplacePage })));
const AutonomyBudgetPage = lazy(() => import('@/pages/AutonomyBudgetPage').then((m) => ({ default: m.AutonomyBudgetPage })));
const ExecutionReliabilityPage = lazy(() => import('@/pages/ExecutionReliabilityPage').then((m) => ({ default: m.ExecutionReliabilityPage })));
const OutboundCampaignsPage = lazy(() => import('@/pages/OutboundCampaignsPage').then((m) => ({ default: m.OutboundCampaignsPage })));
const ReferralsPage = lazy(() => import('@/pages/ReferralsPage').then((m) => ({ default: m.ReferralsPage })));
const LoyaltyPage = lazy(() => import('@/pages/LoyaltyPage').then((m) => ({ default: m.LoyaltyPage })));
const PointsLedgerPage = lazy(() => import('@/pages/PointsLedgerPage').then((m) => ({ default: m.PointsLedgerPage })));
const VoicemailDropsPage = lazy(() => import('@/pages/VoicemailDropsPage').then((m) => ({ default: m.VoicemailDropsPage })));
const VoiceBrandPage = lazy(() => import('@/pages/VoiceBrandPage').then((m) => ({ default: m.VoiceBrandPage })));
const AgentCallersPage = lazy(() => import('@/pages/AgentCallersPage').then((m) => ({ default: m.AgentCallersPage })));
const AgentCommercePage = lazy(() => import('@/pages/AgentCommercePage').then((m) => ({ default: m.AgentCommercePage })));
const CallMaskingPage = lazy(() => import('@/pages/CallMaskingPage').then((m) => ({ default: m.CallMaskingPage })));
const PowerDialerPage = lazy(() => import('@/pages/PowerDialerPage').then((m) => ({ default: m.PowerDialerPage })));
const SpeedToLeadPage = lazy(() => import('@/pages/SpeedToLeadPage').then((m) => ({ default: m.SpeedToLeadPage })));
const LeadPipelinePage = lazy(() => import('@/pages/LeadPipelinePage').then((m) => ({ default: m.LeadPipelinePage })));
const NeighborhoodRevenuePage = lazy(() => import('@/pages/NeighborhoodRevenuePage').then((m) => ({ default: m.NeighborhoodRevenuePage })));
const JobsPage = lazy(() => import('@/pages/JobsPage').then((m) => ({ default: m.JobsPage })));
const JobDetailPage = lazy(() => import('@/pages/JobDetailPage').then((m) => ({ default: m.JobDetailPage })));
const JobsCloseoutQueuePage = lazy(() => import('@/pages/JobsCloseoutQueuePage').then((m) => ({ default: m.JobsCloseoutQueuePage })));
const CalendarPage = lazy(() => import('@/pages/CalendarPage').then((m) => ({ default: m.CalendarPage })));
const CalendarFeedsPage = lazy(() => import('@/pages/CalendarFeedsPage').then((m) => ({ default: m.CalendarFeedsPage })));
const DirectMailPage = lazy(() => import('@/pages/DirectMailPage').then((m) => ({ default: m.DirectMailPage })));
const VoiceResiliencePage = lazy(() => import('@/pages/VoiceResiliencePage').then((m) => ({ default: m.VoiceResiliencePage })));
const RenewalCampaignPage = lazy(() => import('@/pages/RenewalCampaignPage').then((m) => ({ default: m.RenewalCampaignPage })));
const PhoneIntegrationsPage = lazy(() => import('@/pages/FeatureUnavailablePage').then((m) => ({ default: m.FeatureUnavailablePage })));
const WorkOrderGuardPage = lazy(() => import('@/pages/WorkOrderGuardPage').then((m) => ({ default: m.WorkOrderGuardPage })));
const CanvassingPage = lazy(() => import('@/pages/CanvassingPage').then((m) => ({ default: m.CanvassingPage })));
const MailerRedirectPage = lazy(() => import('@/pages/MailerRedirectPage').then((m) => ({ default: m.MailerRedirectPage })));
const BusinessProfilePage = lazy(() => import('@/pages/BusinessProfilePage').then((m) => ({ default: m.BusinessProfilePage })));
const InsightsPage = lazy(() => import('@/pages/InsightsPage').then((m) => ({ default: m.InsightsPage })));
const QuotesPage = lazy(() => import('@/pages/QuotesPage').then((m) => ({ default: m.QuotesPage })));
const QuoteDetailPage = lazy(() => import('@/pages/QuoteDetailPage').then((m) => ({ default: m.QuoteDetailPage })));
const KnowledgeBasePage = lazy(() => import('@/pages/KnowledgeBasePage').then((m) => ({ default: m.KnowledgeBasePage })));
const WorkflowsPage = lazy(() => import('@/pages/WorkflowsPage').then((m) => ({ default: m.WorkflowsPage })));
const WorkflowCompilerPage = lazy(() => import('@/pages/WorkflowCompilerPage').then((m) => ({ default: m.WorkflowCompilerPage })));
const RevenueRecoveryLedgerPage = lazy(() => import('@/pages/RevenueRecoveryLedgerPage').then((m) => ({ default: m.RevenueRecoveryLedgerPage })));
const LeakReportPage = lazy(() => import('@/pages/LeakReportPage').then((m) => ({ default: m.LeakReportPage })));
const PilotResultsPage = lazy(() => import('@/pages/PilotResultsPage').then((m) => ({ default: m.PilotResultsPage })));
const MoneyRecoveredStatementsPage = lazy(() => import('@/pages/MoneyRecoveredStatementsPage').then((m) => ({ default: m.MoneyRecoveredStatementsPage })));
const ValueScoreboardPage = lazy(() => import('@/pages/ValueScoreboardPage').then((m) => ({ default: m.ValueScoreboardPage })));
const StaffValueScoreboardPage = lazy(() => import('@/pages/StaffValueScoreboardPage').then((m) => ({ default: m.StaffValueScoreboardPage })));
const BusinessKpisPage = lazy(() => import('@/pages/BusinessKpisPage').then((m) => ({ default: m.BusinessKpisPage })));
const StaffFounderKpisPage = lazy(() => import('@/pages/StaffFounderKpisPage').then((m) => ({ default: m.StaffFounderKpisPage })));
const StaffCompanyKpisPage = lazy(() => import('@/pages/StaffCompanyKpisPage').then((m) => ({ default: m.StaffCompanyKpisPage })));
const StaffUnitEconomicsPage = lazy(() => import('@/pages/StaffUnitEconomicsPage').then((m) => ({ default: m.StaffUnitEconomicsPage })));
const StaffInvestorUpdatePage = lazy(() => import('@/pages/StaffInvestorUpdatePage').then((m) => ({ default: m.StaffInvestorUpdatePage })));
const StaffActivationFunnelPage = lazy(() => import('@/pages/StaffActivationFunnelPage').then((m) => ({ default: m.StaffActivationFunnelPage })));
const StaffWinLossPage = lazy(() => import('@/pages/StaffWinLossPage').then((m) => ({ default: m.StaffWinLossPage })));
const StaffDecisionLogPage = lazy(() => import('@/pages/StaffDecisionLogPage').then((m) => ({ default: m.StaffDecisionLogPage })));
const StaffSalesPipelinePage = lazy(() => import('@/pages/StaffSalesPipelinePage').then((m) => ({ default: m.StaffSalesPipelinePage })));
const StaffCustomerReferencesPage = lazy(() => import('@/pages/StaffCustomerReferencesPage').then((m) => ({ default: m.StaffCustomerReferencesPage })));
const StaffCorporateDataRoomPage = lazy(() => import('@/pages/StaffCorporateDataRoomPage').then((m) => ({ default: m.StaffCorporateDataRoomPage })));
const StaffCapTablePage = lazy(() => import('@/pages/StaffCapTablePage').then((m) => ({ default: m.StaffCapTablePage })));
const StaffCompetitorWatchPage = lazy(() => import('@/pages/StaffCompetitorWatchPage').then((m) => ({ default: m.StaffCompetitorWatchPage })));
const ResultsPlanPage = lazy(() => import('@/pages/ResultsPlanPage').then((m) => ({ default: m.ResultsPlanPage })));
const InvoiceOutcomesPage = lazy(() => import('@/pages/InvoiceOutcomesPage').then((m) => ({ default: m.InvoiceOutcomesPage })));
const StaffInvoiceOutcomesPage = lazy(() => import('@/pages/StaffInvoiceOutcomesPage').then((m) => ({ default: m.StaffInvoiceOutcomesPage })));
const HowWeVerifyPage = lazy(() => import('@/pages/HowWeVerifyPage').then((m) => ({ default: m.HowWeVerifyPage })));
const MethodologyPage = lazy(() => import('@/pages/MethodologyPage').then((m) => ({ default: m.MethodologyPage })));
const StaffResultsPlanPage = lazy(() => import('@/pages/StaffResultsPlanPage').then((m) => ({ default: m.StaffResultsPlanPage })));
const RevenueProtectionPage = lazy(() => import('@/pages/RevenueProtectionPage').then((m) => ({ default: m.RevenueProtectionPage })));
const BusinessDecisionEnginePage = lazy(() => import('@/pages/BusinessDecisionEnginePage').then((m) => ({ default: m.BusinessDecisionEnginePage })));
const ChiefOfStaffPage = lazy(() => import('@/pages/ChiefOfStaffPage').then((m) => ({ default: m.ChiefOfStaffPage })));
const AskVireekPage = lazy(() => import('@/pages/AskVireekPage').then((m) => ({ default: m.AskVireekPage })));
const QualityBoardPage = lazy(() => import('@/pages/QualityBoardPage').then((m) => ({ default: m.QualityBoardPage })));
const CsrDeskPage = lazy(() => import('@/pages/CsrDeskPage').then((m) => ({ default: m.CsrDeskPage })));
const InterpreterSettingsPage = lazy(() => import('@/pages/InterpreterSettingsPage').then((m) => ({ default: m.InterpreterSettingsPage })));
const LanguageCenterPage = lazy(() => import('@/pages/LanguageCenterPage').then((m) => ({ default: m.LanguageCenterPage })));
const LeadAssignmentPage = lazy(() => import('@/pages/LeadAssignmentPage').then((m) => ({ default: m.LeadAssignmentPage })));
const LeadScoringPage = lazy(() => import('@/pages/LeadScoringPage').then((m) => ({ default: m.LeadScoringPage })));
const TechnicianLeaderboardPage = lazy(() => import('@/pages/TechnicianLeaderboardPage').then((m) => ({ default: m.TechnicianLeaderboardPage })));
const CausalWorldSimulatorPage = lazy(() => import('@/pages/CausalWorldSimulatorPage').then((m) => ({ default: m.CausalWorldSimulatorPage })));
const PartsMarketPage = lazy(() => import('@/pages/PartsMarketPage').then((m) => ({ default: m.PartsMarketPage })));
const PartsIntelligencePage = lazy(() => import('@/pages/PartsIntelligencePage').then((m) => ({ default: m.PartsIntelligencePage })));
const SupplierIntelligencePage = lazy(() => import('@/pages/SupplierIntelligencePage').then((m) => ({ default: m.SupplierIntelligencePage })));
const SupplyIntelligencePage = lazy(() => import('@/pages/SupplyIntelligencePage').then((m) => ({ default: m.SupplyIntelligencePage })));
const ProcurementNetworkPage = lazy(() => import('@/pages/ProcurementNetworkPage').then((m) => ({ default: m.ProcurementNetworkPage })));
const SupplierPortalPage = lazy(() => import('@/pages/SupplierPortalPage').then((m) => ({ default: m.SupplierPortalPage })));
const CommunityModerationPage = lazy(() => import('@/pages/CommunityModerationPage').then((m) => ({ default: m.CommunityModerationPage })));
const StaffWebVitalsPage = lazy(() => import('@/pages/StaffWebVitalsPage').then((m) => ({ default: m.StaffWebVitalsPage })));
const StaffCodeQualityPage = lazy(() => import('@/pages/StaffCodeQualityPage').then((m) => ({ default: m.StaffCodeQualityPage })));
const StaffPricingGovernancePage = lazy(() => import('@/pages/StaffPricingGovernancePage').then((m) => ({ default: m.StaffPricingGovernancePage })));
const StaffDataRightsPage = lazy(() => import('@/pages/StaffDataRightsPage').then((m) => ({ default: m.StaffDataRightsPage })));
const StaffLegalTermsPage = lazy(() => import('@/pages/StaffLegalTermsPage').then((m) => ({ default: m.StaffLegalTermsPage })));
const StaffMfaPolicyPage = lazy(() => import('@/pages/FeatureUnavailablePage').then((m) => ({ default: m.FeatureUnavailablePage })));
const StaffPrivacyRequestsPage = lazy(() => import('@/pages/FeatureUnavailablePage').then((m) => ({ default: m.FeatureUnavailablePage })));
const StaffDisputeRatioPage = lazy(() => import('@/pages/StaffDisputeRatioPage').then((m) => ({ default: m.StaffDisputeRatioPage })));
const StaffAssistantGapsPage = lazy(() => import('@/pages/StaffAssistantGapsPage').then((m) => ({ default: m.StaffAssistantGapsPage })));
const StaffAbusePage = lazy(() => import('@/pages/admin/StaffAbusePage').then((m) => ({ default: m.StaffAbusePage })));
const SupplierApplyPage = lazy(() => import('@/pages/SupplierApplyPage').then((m) => ({ default: m.SupplierApplyPage })));
const StaffProcurementNetworkPage = lazy(() => import('@/pages/StaffProcurementNetworkPage').then((m) => ({ default: m.StaffProcurementNetworkPage })));
const SupplyChainOutcomePage = lazy(() => import('@/pages/SupplyChainOutcomePage').then((m) => ({ default: m.SupplyChainOutcomePage })));
const OutcomeAssurancePage = lazy(() => import('@/pages/OutcomeAssurancePage').then((m) => ({ default: m.OutcomeAssurancePage })));
const OutcomeProofPage = lazy(() => import('@/pages/OutcomeProofPage').then((m) => ({ default: m.OutcomeProofPage })));
const OutcomeIntelligenceNetworkPage = lazy(() => import('@/pages/OutcomeIntelligenceNetworkPage').then((m) => ({ default: m.OutcomeIntelligenceNetworkPage })));
const OutcomeClearinghousePage = lazy(() => import('@/pages/OutcomeClearinghousePage').then((m) => ({ default: m.OutcomeClearinghousePage })));
const OutcomeVerifyPage = lazy(() => import('@/pages/OutcomeVerifyPage').then((m) => ({ default: m.OutcomeVerifyPage })));
const EvidenceMarketplacePage = lazy(() => import('@/pages/EvidenceMarketplacePage').then((m) => ({ default: m.EvidenceMarketplacePage })));
const EvidencePartnersAdminPage = lazy(() => import('@/pages/admin/EvidencePartnersAdminPage').then((m) => ({ default: m.EvidencePartnersAdminPage })));
const StaffCustomersPage = lazy(() => import('@/pages/admin/StaffCustomersPage').then((m) => ({ default: m.StaffCustomersPage })));
const StaffConsolePage = lazy(() => import('@/pages/admin/StaffConsolePage').then((m) => ({ default: m.StaffConsolePage })));
const StaffUsagePage = lazy(() => import('@/pages/admin/StaffUsagePage').then((m) => ({ default: m.StaffUsagePage })));
const StaffNexusPage = lazy(() => import('@/pages/admin/StaffNexusPage').then((m) => ({ default: m.StaffNexusPage })));
const StaffMarginsPage = lazy(() => import('@/pages/admin/StaffMarginsPage').then((m) => ({ default: m.StaffMarginsPage })));
const StaffPartnerCommissionsPage = lazy(() => import('@/pages/admin/StaffPartnerCommissionsPage').then((m) => ({ default: m.StaffPartnerCommissionsPage })));
const LegalReacceptancePage = lazy(() => import('@/pages/LegalReacceptancePage').then((m) => ({ default: m.LegalReacceptancePage })));
const StaffPartnerPayoutsPage = lazy(() => import('@/pages/admin/StaffPartnerPayoutsPage').then((m) => ({ default: m.StaffPartnerPayoutsPage })));
const StaffMdfPage = lazy(() => import('@/pages/admin/StaffMdfPage').then((m) => ({ default: m.StaffMdfPage })));
const StaffPriceBookPage = lazy(() => import('@/pages/admin/StaffPriceBookPage').then((m) => ({ default: m.StaffPriceBookPage })));
const StaffPartnerTiersPage = lazy(() => import('@/pages/admin/StaffPartnerTiersPage').then((m) => ({ default: m.StaffPartnerTiersPage })));
const FeatureFlagsAdminPage = lazy(() => import('@/pages/admin/FeatureFlagsAdminPage').then((m) => ({ default: m.FeatureFlagsAdminPage })));
const EntitlementsAdminPage = lazy(() => import('@/pages/admin/EntitlementsAdminPage').then((m) => ({ default: m.EntitlementsAdminPage })));
const ReleaseSafetyAdminPage = lazy(() => import('@/pages/admin/ReleaseSafetyAdminPage').then((m) => ({ default: m.ReleaseSafetyAdminPage })));
const PilotManagementPage = lazy(() => import('@/pages/admin/PilotManagementPage').then((m) => ({ default: m.PilotManagementPage })));
const DesignPartnersPage = lazy(() => import('@/pages/admin/DesignPartnersPage').then((m) => ({ default: m.DesignPartnersPage })));
const ResearchInsightsPage = lazy(() => import('@/pages/admin/ResearchInsightsPage').then((m) => ({ default: m.ResearchInsightsPage })));
const TruckRollEliminationPage = lazy(() => import('@/pages/TruckRollEliminationPage').then((m) => ({ default: m.TruckRollEliminationPage })));
const EmergencyNetworkPage = lazy(() => import('@/pages/EmergencyNetworkPage').then((m) => ({ default: m.EmergencyNetworkPage })));
const AiReliabilityPage = lazy(() => import('@/pages/AiReliabilityPage').then((m) => ({ default: m.AiReliabilityPage })));
const AiTransparencyPage = lazy(() => import('@/pages/AiTransparencyPage').then((m) => ({ default: m.AiTransparencyPage })));
const ServiceGuaranteePage = lazy(() => import('@/pages/ServiceGuaranteePage').then((m) => ({ default: m.ServiceGuaranteePage })));
const ServiceGuaranteePublicPage = lazy(() => import('@/pages/ServiceGuaranteePublicPage').then((m) => ({ default: m.ServiceGuaranteePublicPage })));
const JoinMembershipPage = lazy(() => import('@/pages/JoinMembershipPage').then((m) => ({ default: m.JoinMembershipPage })));
const FinancingOfferPage = lazy(() => import('@/pages/FinancingOfferPage').then((m) => ({ default: m.FinancingOfferPage })));
const ContinuousImprovementPage = lazy(() => import('@/pages/ContinuousImprovementPage').then((m) => ({ default: m.ContinuousImprovementPage })));
const LearningCompilerPage = lazy(() => import('@/pages/LearningCompilerPage').then((m) => ({ default: m.LearningCompilerPage })));
const OperationsSandboxPage = lazy(() => import('@/pages/OperationsSandboxPage').then((m) => ({ default: m.OperationsSandboxPage })));
const TestModePage = lazy(() => import('@/pages/TestModePage').then((m) => ({ default: m.TestModePage })));
const OperationsLoopPage = lazy(() => import('@/pages/OperationsLoopPage').then((m) => ({ default: m.OperationsLoopPage })));
const PricingFlywheelPage = lazy(() => import('@/pages/PricingFlywheelPage').then((m) => ({ default: m.PricingFlywheelPage })));
const IdentityLearnerPage = lazy(() => import('@/pages/IdentityLearnerPage').then((m) => ({ default: m.IdentityLearnerPage })));
const RegretConsolePage = lazy(() => import('@/pages/RegretConsolePage').then((m) => ({ default: m.RegretConsolePage })));
const BusinessIdentityPage = lazy(() => import('@/pages/BusinessIdentityPage').then((m) => ({ default: m.BusinessIdentityPage })));
const BusinessScientistPage = lazy(() => import('@/pages/BusinessScientistPage').then((m) => ({ default: m.BusinessScientistPage })));
const DecisionDebtPage = lazy(() => import('@/pages/DecisionDebtPage').then((m) => ({ default: m.DecisionDebtPage })));
const OperationsCenterPage = lazy(() => import('@/pages/OperationsCenterPage').then((m) => ({ default: m.OperationsCenterPage })));
const DecisionLedgerPage = lazy(() => import('@/pages/DecisionLedgerPage').then((m) => ({ default: m.DecisionLedgerPage })));
const OutcomePricingPage = lazy(() => import('@/pages/OutcomePricingPage').then((m) => ({ default: m.OutcomePricingPage })));
const ServiceGraphPage = lazy(() => import('@/pages/ServiceGraphPage').then((m) => ({ default: m.ServiceGraphPage })));
const PropertyVisionPage = lazy(() => import('@/pages/PropertyVisionPage').then((m) => ({ default: m.PropertyVisionPage })));
const DataFabricPage = lazy(() => import('@/pages/DataFabricPage').then((m) => ({ default: m.DataFabricPage })));
const CustomerTrustLayerPage = lazy(() => import('@/pages/CustomerTrustLayerPage').then((m) => ({ default: m.CustomerTrustLayerPage })));
const VerifiedServicePage = lazy(() => import('@/pages/VerifiedServicePage').then((m) => ({ default: m.VerifiedServicePage })));
const OperationalEntropyPage = lazy(() => import('@/pages/OperationalEntropyPage').then((m) => ({ default: m.OperationalEntropyPage })));
const BusinessDigitalTwinPage = lazy(() => import('@/pages/BusinessDigitalTwinPage').then((m) => ({ default: m.BusinessDigitalTwinPage })));
const BusinessWorldModelPage = lazy(() => import('@/pages/BusinessWorldModelPage').then((m) => ({ default: m.BusinessWorldModelPage })));
const BusinessRealityPage = lazy(() => import('@/pages/BusinessRealityPage').then((m) => ({ default: m.BusinessRealityPage })));
const DataQualityCenterPage = lazy(() => import('@/pages/DataHealthWorkspacePage').then((m) => ({ default: m.DataHealthWorkspacePage })));
const ExitReadinessPage = lazy(() => import('@/pages/ExitReadinessPage').then((m) => ({ default: m.ExitReadinessPage })));
const SidecarPage = lazy(() => import('@/pages/SidecarPage').then((m) => ({ default: m.SidecarPage })));
const ExitDataRoomPublicPage = lazy(() => import('@/pages/ExitDataRoomPublicPage').then((m) => ({ default: m.ExitDataRoomPublicPage })));
const InvisibleRevenueMapPage = lazy(() => import('@/pages/InvisibleRevenueMapPage').then((m) => ({ default: m.InvisibleRevenueMapPage })));
const CashFlowForecastPage = lazy(() => import('@/pages/CashFlowForecastPage').then((m) => ({ default: m.CashFlowForecastPage })));
const BusinessForecastPage = lazy(() => import('@/pages/BusinessForecastPage').then((m) => ({ default: m.BusinessForecastPage })));
const CashFlowWarRoomPage = lazy(() => import('@/pages/CashFlowWarRoomPage').then((m) => ({ default: m.CashFlowWarRoomPage })));
const BankIntelligencePage = lazy(() => import('@/pages/BankIntelligencePage').then((m) => ({ default: m.BankIntelligencePage })));
const RegionalDemandPage = lazy(() => import('@/pages/RegionalDemandPage').then((m) => ({ default: m.RegionalDemandPage })));
const PriceAccuracyPage = lazy(() => import('@/pages/PriceAccuracyPage').then((m) => ({ default: m.PriceAccuracyPage })));
const PricePolicyPage = lazy(() => import('@/pages/PricePolicyPage').then((m) => ({ default: m.PricePolicyPage })));
const BenchmarksPage = lazy(() => import('@/pages/BenchmarksPage').then((m) => ({ default: m.BenchmarksPage })));
const StateOfCallsReportPage = lazy(() => import('@/pages/StateOfCallsReportPage').then((m) => ({ default: m.StateOfCallsReportPage })));
const CostIndexPage = lazy(() => import('@/pages/CostIndexPage').then((m) => ({ default: m.CostIndexPage })));
const ServiceDataExchangePage = lazy(() => import('@/pages/ServiceDataExchangePage').then((m) => ({ default: m.ServiceDataExchangePage })));
const QuoteAcceptPage = lazy(() => import('@/pages/QuoteAcceptPage').then((m) => ({ default: m.QuoteAcceptPage })));
const SignDocumentPage = lazy(() => import('@/pages/SignDocumentPage').then((m) => ({ default: m.SignDocumentPage })));
const InvoicePage = lazy(() => import('@/pages/InvoicePage').then((m) => ({ default: m.InvoicePage })));
const DashboardSnapshotsPage = lazy(() => import('@/pages/DashboardSnapshotsPage').then((m) => ({ default: m.DashboardSnapshotsPage })));
const SharedDashboardPage = lazy(() => import('@/pages/SharedDashboardPage').then((m) => ({ default: m.SharedDashboardPage })));
const DispatchBoardPage = lazy(() => import('@/pages/DispatchBoardPage').then((m) => ({ default: m.DispatchBoardPage })));
const DispatchRulesPage = lazy(() => import('@/pages/DispatchRulesPage').then((m) => ({ default: m.DispatchRulesPage })));
const DispatchRandomizationPage = lazy(() => import('@/pages/DispatchRandomizationPage').then((m) => ({ default: m.DispatchRandomizationPage })));
const InventoryPage = lazy(() => import('@/pages/InventoryPage').then((m) => ({ default: m.InventoryPage })));
const AssetHubPage = lazy(() => import('@/pages/AssetHubPage').then((m) => ({ default: m.AssetHubPage })));
const InventoryCountsPage = lazy(() => import('@/pages/InventoryCountsPage').then((m) => ({ default: m.InventoryCountsPage })));
const ToolCribPage = lazy(() => import('@/pages/ToolCribPage').then((m) => ({ default: m.ToolCribPage })));
const BreakCompliancePage = lazy(() => import('@/pages/BreakCompliancePage').then((m) => ({ default: m.BreakCompliancePage })));
const LaborSignalsPage = lazy(() => import('@/pages/LaborSignalsPage').then((m) => ({ default: m.LaborSignalsPage })));
const VendorManagementPage = lazy(() => import('@/pages/VendorManagementPage').then((m) => ({ default: m.VendorManagementPage })));
const SupplierCatalogPage = lazy(() => import('@/pages/SupplierCatalogPage').then((m) => ({ default: m.SupplierCatalogPage })));
const PartsSourcingPage = lazy(() => import('@/pages/PartsSourcingPage').then((m) => ({ default: m.PartsSourcingPage })));
const SupplierPunchoutPage = lazy(() => import('@/pages/SupplierPunchoutPage').then((m) => ({ default: m.SupplierPunchoutPage })));
const InsuranceClaimsPage = lazy(() => import('@/pages/InsuranceClaimsPage').then((m) => ({ default: m.InsuranceClaimsPage })));
const RiskIntelligencePage = lazy(() => import('@/pages/RiskIntelligencePage').then((m) => ({ default: m.RiskIntelligencePage })));
const ComplianceCenterPage = lazy(() => import('@/pages/ComplianceCenterPage').then((m) => ({ default: m.ComplianceCenterPage })));
const LeakCasesPage = lazy(() => import('@/pages/LeakCasesPage').then((m) => ({ default: m.LeakCasesPage })));
const PermitCenterPage = lazy(() => import('@/pages/PermitCenterPage').then((m) => ({ default: m.PermitCenterPage })));
const DocumentsPage = lazy(() => import('@/pages/DocumentsPage').then((m) => ({ default: m.DocumentsPage })));
const ComplianceWorkspacePage = lazy(() => import('@/pages/ComplianceWorkspacePage').then((m) => ({ default: m.ComplianceWorkspacePage })));
const GalleryPage = lazy(() => import('@/pages/GalleryPage').then((m) => ({ default: m.GalleryPage })));
const CallbackRootCausePage = lazy(() => import('@/pages/CallbackRootCausePage').then((m) => ({ default: m.CallbackRootCausePage })));
const ReportsPage = lazy(() => import('@/pages/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const ReportsMetricsPage = lazy(() => import('@/pages/ReportsMetricsPage').then((m) => ({ default: m.ReportsMetricsPage })));
const ReportsLibraryPage = lazy(() => import('@/pages/ReportsLibraryPage').then((m) => ({ default: m.ReportsLibraryPage })));
const DataPlatformPage = lazy(() => import('@/pages/DataPlatformPage').then((m) => ({ default: m.DataPlatformPage })));
const BiConnectorsPage = lazy(() => import('@/pages/BiConnectorsPage').then((m) => ({ default: m.BiConnectorsPage })));
const BiExportPage = lazy(() => import('@/pages/BiExportPage').then((m) => ({ default: m.BiExportPage })));
const ScheduledReportsPage = lazy(() => import('@/pages/ScheduledReportsPage').then((m) => ({ default: m.ScheduledReportsPage })));
const JobAutopsyPage = lazy(() => import('@/pages/JobAutopsyPage').then((m) => ({ default: m.JobAutopsyPage })));
const AutonomyReadinessPage = lazy(() => import('@/pages/AutonomyReadinessPage').then((m) => ({ default: m.AutonomyReadinessPage })));
const AccountingPage = lazy(() => import('@/pages/AccountingPage').then((m) => ({ default: m.AccountingPage })));
const MultiEntityAccountingPage = lazy(() => import('@/pages/MultiEntityAccountingPage').then((m) => ({ default: m.MultiEntityAccountingPage })));
const BudgetsPage = lazy(() => import('@/pages/BudgetsPage').then((m) => ({ default: m.BudgetsPage })));
const LocationPrivacyPage = lazy(() => import('@/pages/LocationPrivacyPage').then((m) => ({ default: m.LocationPrivacyPage })));
const SiteSafetyPage = lazy(() => import('@/pages/SiteSafetyPage').then((m) => ({ default: m.SiteSafetyPage })));
const TechnicianSafetyPage = lazy(() => import('@/pages/TechnicianSafetyPage').then((m) => ({ default: m.TechnicianSafetyPage })));
const SafetyReportPage = lazy(() => import('@/pages/SafetyReportPage').then((m) => ({ default: m.SafetyReportPage })));
const TechnicianJhaPage = lazy(() => import('@/pages/TechnicianJhaPage').then((m) => ({ default: m.TechnicianJhaPage })));
const TechnicianMeetingsPage = lazy(() => import('@/pages/TechnicianMeetingsPage').then((m) => ({ default: m.TechnicianMeetingsPage })));
const PerDiemPage = lazy(() => import('@/pages/PerDiemPage').then((m) => ({ default: m.PerDiemPage })));
const SiteSketchesPage = lazy(() => import('@/pages/SiteSketchesPage').then((m) => ({ default: m.SiteSketchesPage })));
const SiteSketchEditorPage = lazy(() => import('@/pages/SiteSketchEditorPage').then((m) => ({ default: m.SiteSketchEditorPage })));
const TalentBoardPage = lazy(() => import('@/pages/TalentBoardPage').then((m) => ({ default: m.TalentBoardPage })));
const TalentJobPage = lazy(() => import('@/pages/TalentJobPage').then((m) => ({ default: m.TalentJobPage })));
const TalentReferencePage = lazy(() => import('@/pages/TalentReferencePage').then((m) => ({ default: m.TalentReferencePage })));
const TalentWorkerPage = lazy(() => import('@/pages/TalentWorkerPage').then((m) => ({ default: m.TalentWorkerPage })));
const TalentNetworkPage = lazy(() => import('@/pages/TalentNetworkPage').then((m) => ({ default: m.TalentNetworkPage })));
const PrevailingWagePage = lazy(() => import('@/pages/PrevailingWagePage').then((m) => ({ default: m.PrevailingWagePage })));
const ChartOfAccountsPage = lazy(() => import('@/pages/ChartOfAccountsPage').then((m) => ({ default: m.ChartOfAccountsPage })));
const MultiEntityReportingPage = lazy(() => import('@/pages/MultiEntityReportingPage').then((m) => ({ default: m.MultiEntityReportingPage })));
const FixedAssetsPage = lazy(() => import('@/pages/FixedAssetsPage').then((m) => ({ default: m.FixedAssetsPage })));
const PayrollPage = lazy(() => import('@/pages/PayrollPage').then((m) => ({ default: m.PayrollPage })));
const TaxCenterPage = lazy(() => import('@/pages/TaxCenterPage').then((m) => ({ default: m.TaxCenterPage })));
const QuickBooksSyncPage = lazy(() => import('@/pages/QuickBooksSyncPage').then((m) => ({ default: m.QuickBooksSyncPage })));
const SessionsPage = lazy(() => import('@/pages/SessionsPage').then((m) => ({ default: m.SessionsPage })));
const VoiceSettingsPage = lazy(() => import('@/pages/VoiceSettingsPage').then((m) => ({ default: m.VoiceSettingsPage })));
const CommissionsPage = lazy(() => import('@/pages/CommissionsPage').then((m) => ({ default: m.CommissionsPage })));
const PayrollSyncPage = lazy(() => import('@/pages/PayrollSyncPage').then((m) => ({ default: m.PayrollSyncPage })));
const PayrollConnectorsPage = lazy(() => import('@/pages/PayrollConnectorsPage').then((m) => ({ default: m.PayrollConnectorsPage })));
const ServiceTwinPage = lazy(() => import('@/pages/ServiceTwinPage').then((m) => ({ default: m.ServiceTwinPage })));
const StatusSettingsPage = lazy(() => import('@/pages/StatusSettingsPage').then((m) => ({ default: m.StatusSettingsPage })));
const JobQualityGateSettingsPage = lazy(() => import('@/pages/JobQualityGateSettingsPage').then((m) => ({ default: m.JobQualityGateSettingsPage })));
const ChatWidgetSettingsPage = lazy(() => import('@/pages/ChatWidgetSettingsPage').then((m) => ({ default: m.ChatWidgetSettingsPage })));
const VideoSessionRoomPage = lazy(() => import('@/pages/VideoSessionRoomPage').then((m) => ({ default: m.VideoSessionRoomPage })));
const VideoSessionsPage = lazy(() => import('@/pages/VideoSessionsPage').then((m) => ({ default: m.VideoSessionsPage })));
const DynamicNumbersPage = lazy(() => import('@/pages/DynamicNumbersPage').then((m) => ({ default: m.DynamicNumbersPage })));
const WebsiteWidgetsPage = lazy(() => import('@/pages/WebsiteWidgetsPage').then((m) => ({ default: m.WebsiteWidgetsPage })));
const WidgetStudioPage = lazy(() => import('@/pages/WidgetStudioPage').then((m) => ({ default: m.WidgetStudioPage })));
const EvidenceChainPage = lazy(() => import('@/pages/EvidenceChainPage').then((m) => ({ default: m.EvidenceChainPage })));
const WarrantyClaimRecoveryPage = lazy(() => import('@/pages/WarrantyClaimRecoveryPage').then((m) => ({ default: m.WarrantyClaimRecoveryPage })));
const SupplierAuditPage = lazy(() => import('@/pages/SupplierAuditPage').then((m) => ({ default: m.SupplierAuditPage })));
const ProtectionPlansPage = lazy(() => import('@/pages/ProtectionPlansPage').then((m) => ({ default: m.ProtectionPlansPage })));
const PublicProtectionPlanPage = lazy(() => import('@/pages/PublicProtectionPlanPage').then((m) => ({ default: m.PublicProtectionPlanPage })));
const ServiceRecoveryPage = lazy(() => import('@/pages/ServiceRecoveryPage').then((m) => ({ default: m.ServiceRecoveryPage })));
const SelfHealingPage = lazy(() => import('@/pages/SelfHealingPage').then((m) => ({ default: m.SelfHealingPage })));
const TemporalRegulationPage = lazy(() => import('@/pages/TemporalRegulationPage').then((m) => ({ default: m.TemporalRegulationPage })));
const TradeCompliancePage = lazy(() => import('@/pages/TradeCompliancePage').then((m) => ({ default: m.TradeCompliancePage })));
const CompoundingFlywheelPage = lazy(() => import('@/pages/CompoundingFlywheelPage').then((m) => ({ default: m.CompoundingFlywheelPage })));
const BusinessImmuneSystemPage = lazy(() => import('@/pages/BusinessImmuneSystemPage').then((m) => ({ default: m.BusinessImmuneSystemPage })));
const LaborMarketplacePage = lazy(() => import('@/pages/LaborMarketplacePage').then((m) => ({ default: m.LaborMarketplacePage })));
const CommercialContractsPage = lazy(() => import('@/pages/CommercialContractsPage').then((m) => ({ default: m.CommercialContractsPage })));
const WorkOrdersPage = lazy(() => import('@/pages/WorkOrdersPage').then((m) => ({ default: m.WorkOrdersPage })));
const ContractIntelligencePage = lazy(() => import('@/pages/ContractIntelligencePage').then((m) => ({ default: m.ContractIntelligencePage })));
const ServiceAgreementsPage = lazy(() => import('@/pages/ServiceAgreementsPage').then((m) => ({ default: m.ServiceAgreementsPage })));
const ServiceAgreementDetailPage = lazy(() => import('@/pages/ServiceAgreementDetailPage').then((m) => ({ default: m.ServiceAgreementDetailPage })));
const CustomerSitesPage = lazy(() => import('@/pages/CustomerSitesPage').then((m) => ({ default: m.CustomerSitesPage })));
const PropertyDigitalTwinPage = lazy(() => import('@/pages/PropertyDigitalTwinPage').then((m) => ({ default: m.PropertyDigitalTwinPage })));
const HomeLifetimeGraphPage = lazy(() => import('@/pages/HomeLifetimeGraphPage').then((m) => ({ default: m.HomeLifetimeGraphPage })));
const HomeCapitalPlanPage = lazy(() => import('@/pages/HomeCapitalPlanPage').then((m) => ({ default: m.HomeCapitalPlanPage })));
const HomePassportNetworkPage = lazy(() => import('@/pages/HomePassportNetworkPage').then((m) => ({ default: m.HomePassportNetworkPage })));
const PermitIntelligencePage = lazy(() => import('@/pages/PermitIntelligencePage').then((m) => ({ default: m.PermitIntelligencePage })));
const ReviewsPage = lazy(() => import('@/pages/ReviewsPage').then((m) => ({ default: m.ReviewsPage })));
const MembershipsPage = lazy(() => import('@/pages/MembershipsPage').then((m) => ({ default: m.MembershipsPage })));
const MembershipRenewalsPage = lazy(() => import('@/pages/MembershipRenewalsPage').then((m) => ({ default: m.MembershipRenewalsPage })));
const RenewMembershipPage = lazy(() => import('@/pages/RenewMembershipPage').then((m) => ({ default: m.RenewMembershipPage })));
const GiftCardsPage = lazy(() => import('@/pages/GiftCardsPage').then((m) => ({ default: m.GiftCardsPage })));
const RecurringJobsPage = lazy(() => import('@/pages/RecurringJobsPage').then((m) => ({ default: m.RecurringJobsPage })));
const TradePacksPage = lazy(() => import('@/pages/TradePacksPage').then((m) => ({ default: m.TradePacksPage })));
const LandscapingPage = lazy(() => import('@/pages/LandscapingPage').then((m) => ({ default: m.LandscapingPage })));
const CommercialPackPage = lazy(() => import('@/pages/CommercialPackPage').then((m) => ({ default: m.CommercialPackPage })));
const PortalSubmissionsPage = lazy(() => import('@/pages/PortalSubmissionsPage').then((m) => ({ default: m.PortalSubmissionsPage })));
const PacksPage = lazy(() => import('@/pages/PacksPage').then((m) => ({ default: m.PacksPage })));
const PestOpsPage = lazy(() => import('@/pages/PestOpsPage').then((m) => ({ default: m.PestOpsPage })));
const StaffPacksPage = lazy(() => import('@/pages/staff/StaffPacksPage').then((m) => ({ default: m.StaffPacksPage })));
const TechnicianTodayPage = lazy(() => import('@/pages/TechnicianTodayPage').then((m) => ({ default: m.TechnicianTodayPage })));
const TechnicianFieldPage = lazy(() => import('@/pages/TechnicianFieldPage').then((m) => ({ default: m.TechnicianFieldPage })));
const TechnicianTimesheetPage = lazy(() => import('@/pages/TechnicianTimesheetPage').then((m) => ({ default: m.TechnicianTimesheetPage })));
const TechnicianJobBriefPage = lazy(() => import('@/pages/TechnicianJobBriefPage').then((m) => ({ default: m.TechnicianJobBriefPage })));
const TechnicianMessagesPage = lazy(() => import('@/pages/TechnicianMessagesPage').then((m) => ({ default: m.TechnicianMessagesPage })));
const TechnicianJobThreadPage = lazy(() => import('@/pages/TechnicianJobThreadPage').then((m) => ({ default: m.TechnicianJobThreadPage })));
const FieldMessagesPage = lazy(() => import('@/pages/FieldMessagesPage').then((m) => ({ default: m.FieldMessagesPage })));
const TechnicianSchedulePage = lazy(() => import('@/pages/TechnicianSchedulePage').then((m) => ({ default: m.TechnicianSchedulePage })));
const TruckStockPage = lazy(() => import('@/pages/TruckStockPage').then((m) => ({ default: m.TruckStockPage })));
const TruckOperationsPage = lazy(() => import('@/pages/TruckOperationsPage').then((m) => ({ default: m.TruckOperationsPage })));
const TechTruckTransfersPage = lazy(() => import('@/pages/TechTruckTransfersPage').then((m) => ({ default: m.TechTruckTransfersPage })));
const TechEarningsPage = lazy(() => import('@/pages/TechEarningsPage').then((m) => ({ default: m.TechEarningsPage })));
const TechnicianDepositsPage = lazy(() => import('@/pages/TechnicianDepositsPage').then((m) => ({ default: m.TechnicianDepositsPage })));
const TechnicianPayPage = lazy(() => import('@/pages/TechnicianPayPage').then((m) => ({ default: m.TechnicianPayPage })));
const PayCapitalPage = lazy(() => import('@/pages/PayCapitalPage').then((m) => ({ default: m.PayCapitalPage })));
const PayControlsAdminPage = lazy(() => import('@/pages/admin/PayControlsAdminPage').then((m) => ({ default: m.PayControlsAdminPage })));
const PaymentProtectionPage = lazy(() => import('@/pages/PaymentProtectionPage').then((m) => ({ default: m.PaymentProtectionPage })));
const ProtectPage = lazy(() => import('@/pages/ProtectPage').then((m) => ({ default: m.ProtectPage })));
const PaymentProtectionAdminPage = lazy(() => import('@/pages/admin/PaymentProtectionAdminPage').then((m) => ({ default: m.PaymentProtectionAdminPage })));
const ExpertAssistInboxPage = lazy(() => import('@/pages/ExpertAssistInboxPage').then((m) => ({ default: m.ExpertAssistInboxPage })));
const ExpertAssistThreadPage = lazy(() => import('@/pages/ExpertAssistThreadPage').then((m) => ({ default: m.ExpertAssistThreadPage })));
const OnCallPage = lazy(() => import('@/pages/OnCallPage').then((m) => ({ default: m.OnCallPage })));
const NotificationRoutingPage = lazy(() => import('@/pages/NotificationRoutingPage').then((m) => ({ default: m.NotificationRoutingPage })));
const MobileSurfacesSettingsPage = lazy(() => import('@/pages/MobileSurfacesSettingsPage').then((m) => ({ default: m.MobileSurfacesSettingsPage })));
const MutualAidPage = lazy(() => import('@/pages/MutualAidPage').then((m) => ({ default: m.MutualAidPage })));
const NetworkHubPage = lazy(() => import('@/pages/NetworkHubPage').then((m) => ({ default: m.NetworkHubPage })));
const NetworkHandoffsPage = lazy(() => import('@/pages/NetworkHandoffsPage').then((m) => ({ default: m.NetworkHandoffsPage })));
const PeerNetworkPage = lazy(() => import('@/pages/PeerNetworkPage').then((m) => ({ default: m.PeerNetworkPage })));
const SkillMarketPage = lazy(() => import('@/pages/SkillMarketPage').then((m) => ({ default: m.SkillMarketPage })));
const CapacityExchangePage = lazy(() => import('@/pages/CapacityExchangePage').then((m) => ({ default: m.CapacityExchangePage })));
const JobBoardPage = lazy(() => import('@/pages/JobBoardPage').then((m) => ({ default: m.JobBoardPage })));
const TechnicianJobBoardPage = lazy(() => import('@/pages/TechnicianJobBoardPage').then((m) => ({ default: m.TechnicianJobBoardPage })));
const JobBoardOfferPage = lazy(() => import('@/pages/JobBoardOfferPage').then((m) => ({ default: m.JobBoardOfferPage })));
const HomeDemandExchangePage = lazy(() => import('@/pages/HomeDemandExchangePage').then((m) => ({ default: m.HomeDemandExchangePage })));
const LabsConsolePage = lazy(() => import('@/pages/LabsConsolePage').then((m) => ({ default: m.LabsConsolePage })));
const ContextEnginePage = lazy(() => import('@/pages/ContextEnginePage').then((m) => ({ default: m.ContextEnginePage })));
const AckEscalationPage = lazy(() => import('@/pages/AckEscalationPage').then((m) => ({ default: m.AckEscalationPage })));
const UnderpricedJobsPage = lazy(() => import('@/pages/UnderpricedJobsPage').then((m) => ({ default: m.UnderpricedJobsPage })));
const ExpensesPage = lazy(() => import('@/pages/ExpensesPage').then((m) => ({ default: m.ExpensesPage })));
const EquipmentLifecyclePage = lazy(() => import('@/pages/EquipmentLifecyclePage').then((m) => ({ default: m.EquipmentLifecyclePage })));
const BuildingTelemetryPage = lazy(() => import('@/pages/BuildingTelemetryPage').then((m) => ({ default: m.BuildingTelemetryPage })));
const EquipmentPassportsPage = lazy(() => import('@/pages/EquipmentPassportsPage').then((m) => ({ default: m.EquipmentPassportsPage })));
const EquipmentPassportDetailPage = lazy(() => import('@/pages/EquipmentPassportDetailPage').then((m) => ({ default: m.EquipmentPassportDetailPage })));
const PublicEquipmentPassportPage = lazy(() => import('@/pages/PublicEquipmentPassportPage').then((m) => ({ default: m.PublicEquipmentPassportPage })));
const PublicTagPage = lazy(() => import('@/pages/PublicTagPage').then((m) => ({ default: m.PublicTagPage })));
const TagsPage = lazy(() => import('@/pages/TagsPage').then((m) => ({ default: m.TagsPage })));
const WarrantyRegisterPage = lazy(() => import('@/pages/WarrantyRegisterPage').then((m) => ({ default: m.WarrantyRegisterPage })));
const PublicHomePassportPage = lazy(() => import('@/pages/PublicHomePassportPage').then((m) => ({ default: m.PublicHomePassportPage })));
const PublicHomePassportCodePage = lazy(() => import('@/pages/PublicHomePassportCodePage').then((m) => ({ default: m.PublicHomePassportCodePage })));
const PublicHomePassportSharePage = lazy(() => import('@/pages/PublicHomePassportSharePage').then((m) => ({ default: m.PublicHomePassportSharePage })));
const HomePassportPilotPage = lazy(() => import('@/pages/HomePassportPilotPage').then((m) => ({ default: m.HomePassportPilotPage })));
const PublicPhotoEvidencePage = lazy(() => import('@/pages/PublicPhotoEvidencePage').then((m) => ({ default: m.PublicPhotoEvidencePage })));
const HomePassportsPage = lazy(() => import('@/pages/HomePassportsPage').then((m) => ({ default: m.HomePassportsPage })));
const HomePassportDetailPage = lazy(() => import('@/pages/HomePassportDetailPage').then((m) => ({ default: m.HomePassportDetailPage })));
const OEMIntelligencePage = lazy(() => import('@/pages/OEMIntelligencePage').then((m) => ({ default: m.OEMIntelligencePage })));
const OemGraphPage = lazy(() => import('@/pages/OemGraphPage').then((m) => ({ default: m.OemGraphPage })));
const RecallCenterPage = lazy(() => import('@/pages/RecallCenterPage').then((m) => ({ default: m.RecallCenterPage })));
const LocationsSettingsPage = lazy(() => import('@/pages/LocationsSettingsPage').then((m) => ({ default: m.LocationsSettingsPage })));
const TimeOffPage = lazy(() => import('@/pages/TimeOffPage').then((m) => ({ default: m.TimeOffPage })));
const HrOnboardingPage = lazy(() => import('@/pages/HrOnboardingPage').then((m) => ({ default: m.HrOnboardingPage })));
const WorkforcePage = lazy(() => import('@/pages/WorkforcePage').then((m) => ({ default: m.WorkforcePage })));
const TemplatesPage = lazy(() => import('@/pages/TemplatesPage').then((m) => ({ default: m.TemplatesPage })));
const GeoGridPage = lazy(() => import('@/pages/GeoGridPage').then((m) => ({ default: m.GeoGridPage })));
const UniversalIdentityPage = lazy(() => import('@/pages/UniversalIdentityPage').then((m) => ({ default: m.UniversalIdentityPage })));
const FieldIntelligencePage = lazy(() => import('@/pages/FieldIntelligencePage').then((m) => ({ default: m.FieldIntelligencePage })));
const HomeHealthPage = lazy(() => import('@/pages/HomeHealthPage').then((m) => ({ default: m.HomeHealthPage })));
const HomeRecordPage = lazy(() => import('@/pages/HomeRecordPage').then((m) => ({ default: m.HomeRecordPage })));
const FleetEconomicsPage = lazy(() => import('@/pages/FleetEconomicsPage').then((m) => ({ default: m.FleetEconomicsPage })));
const TelematicsOSPage = lazy(() => import('@/pages/TelematicsOSPage').then((m) => ({ default: m.TelematicsOSPage })));
const FleetIntelligencePage = lazy(() => import('@/pages/FleetIntelligencePage').then((m) => ({ default: m.FleetIntelligencePage })));
const VehiclesPage = lazy(() => import('@/pages/VehiclesPage').then((m) => ({ default: m.VehiclesPage })));
const TechnicianDvirPage = lazy(() => import('@/pages/TechnicianDvirPage').then((m) => ({ default: m.TechnicianDvirPage })));
const FleetDvirPage = lazy(() => import('@/pages/FleetDvirPage').then((m) => ({ default: m.FleetDvirPage })));
const FuelCardsPage = lazy(() => import('@/pages/FuelCardsPage').then((m) => ({ default: m.FuelCardsPage })));
const CardFeedPage = lazy(() => import('@/pages/CardFeedPage').then((m) => ({ default: m.CardFeedPage })));
const VendorRmaPage = lazy(() => import('@/pages/VendorRmaPage').then((m) => ({ default: m.VendorRmaPage })));
const LiveMapPage = lazy(() => import('@/pages/LiveMapPage').then((m) => ({ default: m.LiveMapPage })));
const WallboardPage = lazy(() => import('@/pages/WallboardPage').then((m) => ({ default: m.WallboardPage })));
const TodayPage = lazy(() => import('@/pages/TodayPage').then((m) => ({ default: m.TodayPage })));
const TodayWallboardPage = lazy(() => import('@/pages/TodayWallboardPage').then((m) => ({ default: m.TodayWallboardPage })));
const PlanStepPage = lazy(() => import('@/pages/onboarding/PlanStepPage').then((m) => ({ default: m.PlanStepPage })));
const EmbeddedCheckoutPage = lazy(() => import('@/pages/onboarding/EmbeddedCheckoutPage').then((m) => ({ default: m.EmbeddedCheckoutPage })));
const FirstCallPage = lazy(() => import('@/components/first-call/FirstCallExperience').then((m) => ({ default: m.FirstCallExperience })));
const WallboardSettingsPage = lazy(() => import('@/pages/WallboardSettingsPage').then((m) => ({ default: m.WallboardSettingsPage })));
const KioskPage = lazy(() => import('@/pages/FeatureUnavailablePage').then((m) => ({ default: m.FeatureUnavailablePage })));
const KioskSettingsPage = lazy(() => import('@/pages/FeatureUnavailablePage').then((m) => ({ default: m.FeatureUnavailablePage })));
const DlpSettingsPage = lazy(() => import('@/pages/FeatureUnavailablePage').then((m) => ({ default: m.FeatureUnavailablePage })));
const FieldEvidencePage = lazy(() => import('@/pages/FieldEvidencePage').then((m) => ({ default: m.FieldEvidencePage })));
const CustomerTrustBankPage = lazy(() => import('@/pages/CustomerTrustBankPage').then((m) => ({ default: m.CustomerTrustBankPage })));
const SwitchingShieldPage = lazy(() => import('@/pages/SwitchingShieldPage').then((m) => ({ default: m.SwitchingShieldPage })));
const NextBestActionsPage = lazy(() => import('@/pages/NextBestActionsPage').then((m) => ({ default: m.NextBestActionsPage })));
const CallQueuePage = lazy(() => import('@/pages/CallQueuePage').then((m) => ({ default: m.CallQueuePage })));
const DeskPage = lazy(() => import('@/pages/DeskPage').then((m) => ({ default: m.DeskPage })));
const RescueLoopPage = lazy(() => import('@/pages/RescueLoopPage').then((m) => ({ default: m.RescueLoopPage })));
const DiagnosisCopilotPage = lazy(() => import('@/pages/DiagnosisCopilotPage').then((m) => ({ default: m.DiagnosisCopilotPage })));
const ServiceIntelligenceLoopPage = lazy(() => import('@/pages/ServiceIntelligenceLoopPage').then((m) => ({ default: m.ServiceIntelligenceLoopPage })));
const DurationIntelligencePage = lazy(() => import('@/pages/DurationIntelligencePage').then((m) => ({ default: m.DurationIntelligencePage })));
const FailureGenomePage = lazy(() => import('@/pages/FailureGenomePage').then((m) => ({ default: m.FailureGenomePage })));
const LiveCopilotPage = lazy(() => import('@/pages/LiveCopilotPage').then((m) => ({ default: m.LiveCopilotPage })));
const MarginGuardrailsPage = lazy(() => import('@/pages/MarginGuardrailsPage').then((m) => ({ default: m.MarginGuardrailsPage })));
const PromoCodesPage = lazy(() => import('@/pages/PromoCodesPage').then((m) => ({ default: m.PromoCodesPage })));
const QuoteTruthEnginePage = lazy(() => import('@/pages/QuoteTruthEnginePage').then((m) => ({ default: m.QuoteTruthEnginePage })));
const OperationalTruthPage = lazy(() => import('@/pages/OperationalTruthPage').then((m) => ({ default: m.OperationalTruthPage })));
const IncentiveEnginePage = lazy(() => import('@/pages/IncentiveEnginePage').then((m) => ({ default: m.IncentiveEnginePage })));
const InstallProjectsPage = lazy(() => import('@/pages/InstallProjectsPage').then((m) => ({ default: m.InstallProjectsPage })));
const ChangeOrdersPage = lazy(() => import('@/pages/ChangeOrdersPage').then((m) => ({ default: m.ChangeOrdersPage })));
const PublicChangeOrderPage = lazy(() => import('@/pages/PublicChangeOrderPage').then((m) => ({ default: m.PublicChangeOrderPage })));
const ProjectProgressPage = lazy(() => import('@/pages/ProjectProgressPage').then((m) => ({ default: m.ProjectProgressPage })));
const PublicLienWaiverPage = lazy(() => import('@/pages/PublicLienWaiverPage').then((m) => ({ default: m.PublicLienWaiverPage })));
const RebateIntelligencePage = lazy(() => import('@/pages/RebateIntelligencePage').then((m) => ({ default: m.RebateIntelligencePage })));
const CloseoutBoardPage = lazy(() => import('@/pages/CloseoutBoardPage').then((m) => ({ default: m.CloseoutBoardPage })));
const RepairReplaceAdvisorPage = lazy(() => import('@/pages/RepairReplaceAdvisorPage').then((m) => ({ default: m.RepairReplaceAdvisorPage })));
const EnergyIntelligencePage = lazy(() => import('@/pages/EnergyIntelligencePage').then((m) => ({ default: m.EnergyIntelligencePage })));
const SalesHubPage = lazy(() => import('@/pages/SalesHubPage').then((m) => ({ default: m.SalesHubPage })));
const PriceBookPage = lazy(() => import('@/pages/PriceBookPage').then((m) => ({ default: m.PriceBookPage })));
const TakeoffPage = lazy(() => import('@/pages/TakeoffPage').then((m) => ({ default: m.TakeoffPage })));
const TakeoffDetailPage = lazy(() => import('@/pages/TakeoffDetailPage').then((m) => ({ default: m.TakeoffDetailPage })));
const PriceListsPage = lazy(() => import('@/pages/PriceListsPage').then((m) => ({ default: m.PriceListsPage })));
const FormBuilderPage = lazy(() => import('@/pages/FormBuilderPage').then((m) => ({ default: m.FormBuilderPage })));
const JobTemplatesPage = lazy(() => import('@/pages/JobTemplatesPage').then((m) => ({ default: m.JobTemplatesPage })));
const DocumentTemplatesPage = lazy(() => import('@/pages/DocumentTemplatesPage').then((m) => ({ default: m.DocumentTemplatesPage })));
const SopLibraryPage = lazy(() => import('@/pages/SopLibraryPage').then((m) => ({ default: m.SopLibraryPage })));
const SdsLibraryPage = lazy(() => import('@/pages/SdsLibraryPage').then((m) => ({ default: m.SdsLibraryPage })));
const ValuationPage = lazy(() => import('@/pages/ValuationPage').then((m) => ({ default: m.ValuationPage })));
const SopTrainingPage = lazy(() => import('@/pages/SopTrainingPage').then((m) => ({ default: m.SopTrainingPage })));
const ServiceCatalogPage = lazy(() => import('@/pages/ServiceCatalogPage').then((m) => ({ default: m.ServiceCatalogPage })));
const AutomationMarketplacePage = lazy(() => import('@/pages/AutomationMarketplacePage').then((m) => ({ default: m.AutomationMarketplacePage })));
const FranchiseCommandCenterPage = lazy(() => import('@/pages/FranchiseCommandCenterPage').then((m) => ({ default: m.FranchiseCommandCenterPage })));
const FranchiseGovernancePage = lazy(() => import('@/pages/FranchiseGovernancePage').then((m) => ({ default: m.FranchiseGovernancePage })));
const BusinessContradictionsPage = lazy(() => import('@/pages/BusinessContradictionsPage').then((m) => ({ default: m.BusinessContradictionsPage })));
const CounterfactualLibraryPage = lazy(() => import('@/pages/CounterfactualLibraryPage').then((m) => ({ default: m.CounterfactualLibraryPage })));
const OrganizationalMemoryPage = lazy(() => import('@/pages/OrganizationalMemoryPage').then((m) => ({ default: m.OrganizationalMemoryPage })));
const CausalRoiAttributionPage = lazy(() => import('@/pages/CausalRoiAttributionPage').then((m) => ({ default: m.CausalRoiAttributionPage })));
const FieldScientistPage = lazy(() => import('@/pages/FieldScientistPage').then((m) => ({ default: m.FieldScientistPage })));
const CounterfactualRealityEnginePage = lazy(() => import('@/pages/CounterfactualRealityEnginePage').then((m) => ({ default: m.CounterfactualRealityEnginePage })));
const CausalChainsPage = lazy(() => import('@/pages/CausalChainsPage').then((m) => ({ default: m.CausalChainsPage })));
const ReceivablesIntelligencePage = lazy(() => import('@/pages/ReceivablesIntelligencePage').then((m) => ({ default: m.ReceivablesIntelligencePage })));
const RevenueRadarPage = lazy(() => import('@/pages/RevenueRadarPage').then((m) => ({ default: m.RevenueRadarPage })));
const PaymentPlansPage = lazy(() => import('@/pages/PaymentPlansPage').then((m) => ({ default: m.PaymentPlansPage })));
const PayByBankPage = lazy(() => import('@/pages/PayByBankPage').then((m) => ({ default: m.PayByBankPage })));
const DisputesPage = lazy(() => import('@/pages/DisputesPage').then((m) => ({ default: m.DisputesPage })));
const CollectionsPage = lazy(() => import('@/pages/CollectionsPage').then((m) => ({ default: m.CollectionsPage })));
const MoneyFrontPage = lazy(() => import('@/pages/MoneyDeskPage').then((m) => ({ default: m.MoneyDeskPage })));
const CustomerStatementsPage = lazy(() => import('@/pages/CustomerStatementsPage').then((m) => ({ default: m.CustomerStatementsPage })));
const RevenueCausalityGraphPage = lazy(() => import('@/pages/RevenueCausalityGraphPage').then((m) => ({ default: m.RevenueCausalityGraphPage })));
const AdaptiveDiagnosticsPage = lazy(() => import('@/pages/AdaptiveDiagnosticsPage').then((m) => ({ default: m.AdaptiveDiagnosticsPage })));
const PredictiveFailurePage = lazy(() => import('@/pages/PredictiveFailurePage').then((m) => ({ default: m.PredictiveFailurePage })));
const LiveCallsPage = lazy(() => import('@/pages/LiveCallsPage').then((m) => ({ default: m.LiveCallsPage })));
const LiveOpsPage = lazy(() => import('@/pages/LiveOpsPage').then((m) => ({ default: m.LiveOpsPage })));
const MassIncidentsPage = lazy(() => import('@/pages/MassIncidentsPage').then((m) => ({ default: m.MassIncidentsPage })));
const VerificationNetworkPage = lazy(() => import('@/pages/VerificationNetworkPage').then((m) => ({ default: m.VerificationNetworkPage })));
const PhysicalEconomyNetworkPage = lazy(() => import('@/pages/PhysicalEconomyNetworkPage').then((m) => ({ default: m.PhysicalEconomyNetworkPage })));
const InvoicesPage = lazy(() => import('@/pages/InvoicesPage').then((m) => ({ default: m.InvoicesPage })));
const InvoiceDetailPage = lazy(() => import('@/pages/InvoiceDetailPage').then((m) => ({ default: m.InvoiceDetailPage })));
const NegativeKnowledgeStorePage = lazy(() => import('@/pages/NegativeKnowledgeStorePage').then((m) => ({ default: m.NegativeKnowledgeStorePage })));
const KnowledgeCapturePage = lazy(() => import('@/pages/KnowledgeCapturePage').then((m) => ({ default: m.KnowledgeCapturePage })));
const FailureAtlasPage = lazy(() => import('@/pages/FailureAtlasPage').then((m) => ({ default: m.FailureAtlasPage })));
const FeedbackAnalyticsPage = lazy(() => import('@/pages/FeedbackAnalyticsPage').then((m) => ({ default: m.FeedbackAnalyticsPage })));
const WeeklyScorecardPage = lazy(() => import('@/pages/WeeklyScorecardPage').then((m) => ({ default: m.WeeklyScorecardPage })));
const MoneyScorecardPage = lazy(() => import('@/pages/MoneyScorecardPage').then((m) => ({ default: m.MoneyScorecardPage })));
const ImportsPage = lazy(() => import('@/pages/ImportsPage').then((m) => ({ default: m.ImportsPage })));
const AccountHealthPage = lazy(() => import('@/pages/AccountHealthPage').then((m) => ({ default: m.AccountHealthPage })));
const MigrationChecklistPage = lazy(() => import('@/pages/MigrationChecklistPage').then((m) => ({ default: m.MigrationChecklistPage })));
const LearnPage = lazy(() => import('@/pages/LearnPage').then((m) => ({ default: m.LearnPage })));
const PhonePaymentsPage = lazy(() => import('@/pages/PhonePaymentsPage').then((m) => ({ default: m.PhonePaymentsPage })));
const HiddenTechnicianPage = lazy(() => import('@/pages/HiddenTechnicianPage').then((m) => ({ default: m.HiddenTechnicianPage })));
const HoursAuditPage = lazy(() => import('@/pages/HoursAuditPage').then((m) => ({ default: m.HoursAuditPage })));
const CommitmentGraphPage = lazy(() => import('@/pages/CommitmentGraphPage').then((m) => ({ default: m.CommitmentGraphPage })));
const CompanyReflexesPage = lazy(() => import('@/pages/CompanyReflexesPage').then((m) => ({ default: m.CompanyReflexesPage })));
const BusinessEvolutionRoadmapPage = lazy(() => import('@/pages/BusinessEvolutionRoadmapPage').then((m) => ({ default: m.BusinessEvolutionRoadmapPage })));
const BusinessConstitutionPage = lazy(() => import('@/pages/BusinessConstitutionPage').then((m) => ({ default: m.BusinessConstitutionPage })));
const MarketIntelligencePage = lazy(() => import('@/pages/MarketIntelligencePage').then((m) => ({ default: m.MarketIntelligencePage })));
const GovernanceCenterPage = lazy(() => import('@/pages/GovernanceCenterPage').then((m) => ({ default: m.GovernanceCenterPage })));
const SelfEvolvingModelPage = lazy(() => import('@/pages/SelfEvolvingModelPage').then((m) => ({ default: m.SelfEvolvingModelPage })));
const ValueAtRiskPage = lazy(() => import('@/pages/ValueAtRiskPage').then((m) => ({ default: m.ValueAtRiskPage })));
const RevenueAutopsyPage = lazy(() => import('@/pages/RevenueAutopsyPage').then((m) => ({ default: m.RevenueAutopsyPage })));
const AutopsyStudioPage = lazy(() => import('@/pages/AutopsyStudioPage').then((m) => ({ default: m.AutopsyStudioPage })));
const LtvAutopilotPage = lazy(() => import('@/pages/LtvAutopilotPage').then((m) => ({ default: m.LtvAutopilotPage })));
const BottleneckMarketMakerPage = lazy(() => import('@/pages/BottleneckMarketMakerPage').then((m) => ({ default: m.BottleneckMarketMakerPage })));
const PreventiveMaintenanceCommandCenterPage = lazy(() => import('@/pages/PreventiveMaintenanceCommandCenterPage').then((m) => ({ default: m.PreventiveMaintenanceCommandCenterPage })));
const UncertaintyMapPage = lazy(() => import('@/pages/UncertaintyMapPage').then((m) => ({ default: m.UncertaintyMapPage })));
const UnknownsEnginePage = lazy(() => import('@/pages/UnknownsEnginePage').then((m) => ({ default: m.UnknownsEnginePage })));
const EventBusPage = lazy(() => import('@/pages/EventBusPage').then((m) => ({ default: m.EventBusPage })));
const EventPredictionMeshPage = lazy(() => import('@/pages/EventPredictionMeshPage').then((m) => ({ default: m.EventPredictionMeshPage })));
const ActivityLedgerPage = lazy(() => import('@/pages/ActivityLedgerPage').then((m) => ({ default: m.ActivityLedgerPage })));
const WorkflowHealthPage = lazy(() => import('@/pages/WorkflowHealthPage').then((m) => ({ default: m.WorkflowHealthPage })));
const TrashPage = lazy(() => import('@/pages/TrashPage').then((m) => ({ default: m.TrashPage })));
const DuplicatesPage = lazy(() => import('@/pages/DuplicatesPage').then((m) => ({ default: m.DuplicatesPage })));
const ComplianceRulesPage = lazy(() => import('@/pages/ComplianceRulesPage').then((m) => ({ default: m.ComplianceRulesPage })));
const FairSalePage = lazy(() => import('@/pages/FairSalePage').then((m) => ({ default: m.FairSalePage })));
const RescissionPage = lazy(() => import('@/pages/RescissionPage').then((m) => ({ default: m.RescissionPage })));
const ConsumerProtectionPage = lazy(() => import('@/pages/ConsumerProtectionPage').then((m) => ({ default: m.ConsumerProtectionPage })));
const RescissionPublicPage = lazy(() => import('@/pages/RescissionPublicPage').then((m) => ({ default: m.RescissionPublicPage })));
const FairSalePromisePage = lazy(() => import('@/pages/FairSalePromisePage').then((m) => ({ default: m.FairSalePromisePage })));
const TechnicianCapacityPage = lazy(() => import('@/pages/TechnicianCapacityPage').then((m) => ({ default: m.TechnicianCapacityPage })));
const ServiceAreasPage = lazy(() => import('@/pages/ServiceAreasPage').then((m) => ({ default: m.ServiceAreasPage })));
const CapacityDemandPage = lazy(() => import('@/pages/CapacityDemandPage').then((m) => ({ default: m.CapacityDemandPage })));
const CapacityGuardPage = lazy(() => import('@/pages/CapacityGuardPage').then((m) => ({ default: m.CapacityGuardPage })));
const CashConversionPage = lazy(() => import('@/pages/CashConversionPage').then((m) => ({ default: m.CashConversionPage })));
const BackfillClaimPage = lazy(() => import('@/pages/BackfillClaimPage').then((m) => ({ default: m.BackfillClaimPage })));
const StaffingForecastPage = lazy(() => import('@/pages/StaffingForecastPage').then((m) => ({ default: m.StaffingForecastPage })));
const PlanningBoardPage = lazy(() => import('@/pages/PlanningBoardPage').then((m) => ({ default: m.PlanningBoardPage })));
const SeasonalRevenueStabilizerPage = lazy(() => import('@/pages/SeasonalRevenueStabilizerPage').then((m) => ({ default: m.SeasonalRevenueStabilizerPage })));
const WorkforceEquilibriumPage = lazy(() => import('@/pages/WorkforceEquilibriumPage').then((m) => ({ default: m.WorkforceEquilibriumPage })));
const TechnicianRetentionPage = lazy(() => import('@/pages/TechnicianRetentionPage').then((m) => ({ default: m.TechnicianRetentionPage })));
const BusinessDriftPage = lazy(() => import('@/pages/BusinessDriftPage').then((m) => ({ default: m.BusinessDriftPage })));
const ExecutiveReportsPage = lazy(() => import('@/pages/ExecutiveReportsPage').then((m) => ({ default: m.ExecutiveReportsPage })));
const OpportunityCostLedgerPage = lazy(() => import('@/pages/OpportunityCostLedgerPage').then((m) => ({ default: m.OpportunityCostLedgerPage })));
const CausalShockSimulatorPage = lazy(() => import('@/pages/CausalShockSimulatorPage').then((m) => ({ default: m.CausalShockSimulatorPage })));
const TechnicianPerformancePage = lazy(() => import('@/pages/TechnicianPerformancePage').then((m) => ({ default: m.TechnicianPerformancePage })));
const TechnicianSkillGraphPage = lazy(() => import('@/pages/TechnicianSkillGraphPage').then((m) => ({ default: m.TechnicianSkillGraphPage })));
const TrustHubPage = lazy(() => import('@/pages/TrustHubPage').then((m) => ({ default: m.TrustHubPage })));
const PublicTrustCenterPage = lazy(() => import('@/pages/PublicTrustCenterPage').then((m) => ({ default: m.PublicTrustCenterPage })));
const TechnicianTrustPassportPage = lazy(() => import('@/pages/TechnicianTrustPassportPage').then((m) => ({ default: m.TechnicianTrustPassportPage })));
const TechnicianIdentityGraphPage = lazy(() => import('@/pages/TechnicianIdentityGraphPage').then((m) => ({ default: m.TechnicianIdentityGraphPage })));
const PublicTechnicianPassportPage = lazy(() => import('@/pages/PublicTechnicianPassportPage').then((m) => ({ default: m.PublicTechnicianPassportPage })));
const ReputationCredentialsPage = lazy(() => import('@/pages/ReputationCredentialsPage').then((m) => ({ default: m.ReputationCredentialsPage })));
const PublicReputationCredentialPage = lazy(() => import('@/pages/PublicReputationCredentialPage').then((m) => ({ default: m.PublicReputationCredentialPage })));
const HomeServicePassportPage = lazy(() => import('@/pages/HomeServicePassportPage').then((m) => ({ default: m.HomeServicePassportPage })));
const TechnicianSimulatorPage = lazy(() => import('@/pages/TechnicianSimulatorPage').then((m) => ({ default: m.TechnicianSimulatorPage })));
const TechnicianApprenticeshipPage = lazy(() => import('@/pages/TechnicianApprenticeshipPage').then((m) => ({ default: m.TechnicianApprenticeshipPage })));
const AdoptionOSPage = lazy(() => import('@/pages/AdoptionOSPage').then((m) => ({ default: m.AdoptionOSPage })));
const FirstTimeFixAutopilotPage = lazy(() => import('@/pages/FirstTimeFixAutopilotPage').then((m) => ({ default: m.FirstTimeFixAutopilotPage })));
const ResolutionProbabilityPage = lazy(() => import('@/pages/ResolutionProbabilityPage').then((m) => ({ default: m.ResolutionProbabilityPage })));
const OpsExperimentsPage = lazy(() => import('@/pages/OpsExperimentsPage').then((m) => ({ default: m.OpsExperimentsPage })));
const OutcomeBenchmarkNetworkPage = lazy(() => import('@/pages/OutcomeBenchmarkNetworkPage').then((m) => ({ default: m.OutcomeBenchmarkNetworkPage })));
const NetworkPage = lazy(() => import('@/pages/NetworkPage').then((m) => ({ default: m.NetworkPage })));
const AiCallQaPage = lazy(() => import('@/pages/AiCallQaPage').then((m) => ({ default: m.AiCallQaPage })));
const StaffCallQaPage = lazy(() => import('@/pages/StaffCallQaPage').then((m) => ({ default: m.StaffCallQaPage })));
const InsightsPublicPage = lazy(() => import('@/pages/InsightsPublicPage').then((m) => ({ default: m.InsightsPublicPage })));
const InsightsSettingsPage = lazy(() => import('@/pages/InsightsSettingsPage').then((m) => ({ default: m.InsightsSettingsPage })));
const ClickToCashAttributionPage = lazy(() => import('@/pages/ClickToCashAttributionPage').then((m) => ({ default: m.ClickToCashAttributionPage })));
const LeadMarketplacesPage = lazy(() => import('@/pages/LeadMarketplacesPage').then((m) => ({ default: m.LeadMarketplacesPage })));
const ThirdPartyIntakePage = lazy(() => import('@/pages/ThirdPartyIntakePage').then((m) => ({ default: m.ThirdPartyIntakePage })));
const DemandOsPage = lazy(() => import('@/pages/DemandOsPage').then((m) => ({ default: m.DemandOsPage })));
const AdvancedRoutingPage = lazy(() => import('@/pages/AdvancedRoutingPage').then((m) => ({ default: m.AdvancedRoutingPage })));
const BlocklistPage = lazy(() => import('@/pages/BlocklistPage').then((m) => ({ default: m.BlocklistPage })));
const CallRoutingPage = lazy(() => import('@/pages/CallRoutingPage').then((m) => ({ default: m.CallRoutingPage })));
const CallFlowsPage = lazy(() => import('@/pages/CallFlowsPage').then((m) => ({ default: m.CallFlowsPage })));
const WeatherSurgeIntelligencePage = lazy(() => import('@/pages/WeatherSurgeIntelligencePage').then((m) => ({ default: m.WeatherSurgeIntelligencePage })));
const EmergencyOperationsPage = lazy(() => import('@/pages/EmergencyOperationsPage').then((m) => ({ default: m.EmergencyOperationsPage })));
const ProfitabilityPage = lazy(() => import('@/pages/ProfitabilityPage').then((m) => ({ default: m.ProfitabilityPage })));
const EconomicAutopilotPage = lazy(() => import('@/pages/EconomicAutopilotPage').then((m) => ({ default: m.EconomicAutopilotPage })));
const TeamPage = lazy(() => import('@/pages/TeamPage').then((m) => ({ default: m.TeamPage })));
const TeamAccessPage = lazy(() => import('@/pages/TeamAccessPage').then((m) => ({ default: m.TeamAccessPage })));
const OrgChartPage = lazy(() => import('@/pages/OrgChartPage').then((m) => ({ default: m.OrgChartPage })));
const TechnicianDetailPage = lazy(() => import('@/pages/TechnicianDetailPage').then((m) => ({ default: m.TechnicianDetailPage })));
const BillingPage = lazy(() => import('@/pages/BillingPage').then((m) => ({ default: m.BillingPage })));
const BillingPlansPage = lazy(() => import('@/pages/BillingPlansPage').then((m) => ({ default: m.BillingPlansPage })));
const PlanLimitsPage = lazy(() => import('@/pages/PlanLimitsPage').then((m) => ({ default: m.PlanLimitsPage })));
const CancelSubscriptionPage = lazy(() => import('@/pages/CancelSubscriptionPage').then((m) => ({ default: m.CancelSubscriptionPage })));
const FinancingCenterPage = lazy(() => import('@/pages/FinancingCenterPage').then((m) => ({ default: m.FinancingCenterPage })));
const FinancingPartnersPage = lazy(() => import('@/pages/FinancingPartnersPage').then((m) => ({ default: m.FinancingPartnersPage })));
const UpdatePaymentMethodPage = lazy(() => import('@/pages/UpdatePaymentMethodPage').then((m) => ({ default: m.UpdatePaymentMethodPage })));
const SlackTeamsSettingsPage = lazy(() => import('@/pages/SlackTeamsSettingsPage').then((m) => ({ default: m.SlackTeamsSettingsPage })));
const BillingInvoicesPage = lazy(() => import('@/pages/BillingInvoicesPage').then((m) => ({ default: m.BillingInvoicesPage })));
const IntegrationsPage = lazy(() => import('@/pages/IntegrationsPage').then((m) => ({ default: m.IntegrationsPage })));
const PaymentsPage = lazy(() => import('@/pages/PaymentsPage').then((m) => ({ default: m.PaymentsPage })));
const RefundsPage = lazy(() => import('@/pages/RefundsPage').then((m) => ({ default: m.RefundsPage })));
const PaymentResultPage = lazy(() => import('@/pages/PaymentResultPage').then((m) => ({ default: m.PaymentResultPage })));
const PublicPaymentPage = lazy(() => import('@/pages/PublicPaymentPage').then((m) => ({ default: m.PublicPaymentPage })));
const SplitPayerPayPage = lazy(() => import('@/pages/SplitPayerPayPage').then((m) => ({ default: m.SplitPayerPayPage })));
const PrivacyPage = lazy(() => import('@/pages/PrivacyPage').then((m) => ({ default: m.PrivacyPage })));
const CookiePolicyPage = lazy(() => import('@/pages/CookiePolicyPage').then((m) => ({ default: m.CookiePolicyPage })));
const TermsPage = lazy(() => import('@/pages/TermsPage').then((m) => ({ default: m.TermsPage })));
const DpaPage = lazy(() => import('@/pages/DpaPage').then((m) => ({ default: m.DpaPage })));
const SpeakUpPage = lazy(() => import('@/pages/SpeakUpPage').then((m) => ({ default: m.SpeakUpPage })));
const ImpressumPage = lazy(() => import('@/pages/ImpressumPage').then((m) => ({ default: m.ImpressumPage })));
const SubprocessorsPage = lazy(() => import('@/pages/SubprocessorsPage').then((m) => ({ default: m.SubprocessorsPage })));
const TrustPackPage = lazy(() => import('@/pages/TrustPackPage').then((m) => ({ default: m.TrustPackPage })));
const SecurityPortalPage = lazy(() => import('@/pages/SecurityPortalPage').then((m) => ({ default: m.SecurityPortalPage })));
const StaffTrustAdminPage = lazy(() => import('@/pages/StaffTrustAdminPage').then((m) => ({ default: m.StaffTrustAdminPage })));
const StaffTerritoriesPage = lazy(() => import('@/pages/StaffTerritoriesPage').then((m) => ({ default: m.StaffTerritoriesPage })));
const TerritoriesPage = lazy(() => import('@/pages/TerritoriesPage').then((m) => ({ default: m.TerritoriesPage })));
const StaffChurnSavePage = lazy(() => import('@/pages/StaffChurnSavePage').then((m) => ({ default: m.StaffChurnSavePage })));
const StaffRenewalsPage = lazy(() => import('@/pages/StaffRenewalsPage').then((m) => ({ default: m.StaffRenewalsPage })));
const StaffTelemarketingRegistrationsPage = lazy(() => import('@/pages/StaffTelemarketingRegistrationsPage').then((m) => ({ default: m.StaffTelemarketingRegistrationsPage })));
const StaffTelecomProvidersPage = lazy(() => import('@/pages/StaffTelecomProvidersPage').then((m) => ({ default: m.StaffTelecomProvidersPage })));
const StaffPartnerProgrammesPage = lazy(() => import('@/pages/StaffPartnerProgrammesPage').then((m) => ({ default: m.StaffPartnerProgrammesPage })));
const StaffVendorRegisterPage = lazy(() => import('@/pages/StaffVendorRegisterPage').then((m) => ({ default: m.StaffVendorRegisterPage })));
const StaffContractCommitmentsPage = lazy(() => import('@/pages/StaffContractCommitmentsPage').then((m) => ({ default: m.StaffContractCommitmentsPage })));
const StaffEnterpriseRisksPage = lazy(() => import('@/pages/StaffEnterpriseRisksPage').then((m) => ({ default: m.StaffEnterpriseRisksPage })));
const StaffContractsPage = lazy(() => import('@/pages/StaffContractsPage').then((m) => ({ default: m.StaffContractsPage })));
const StaffChangeCalendarPage = lazy(() => import('@/pages/StaffChangeCalendarPage').then((m) => ({ default: m.StaffChangeCalendarPage })));
const DesignSystemDocsPage = lazy(() => import('@/pages/DesignSystemDocsPage').then((m) => ({ default: m.DesignSystemDocsPage })));
const OffboardingPage = lazy(() => import('@/pages/OffboardingPage').then((m) => ({ default: m.OffboardingPage })));
const StaffOffboardingPage = lazy(() => import('@/pages/StaffOffboardingPage').then((m) => ({ default: m.StaffOffboardingPage })));
const StaffCoiPage = lazy(() => import('@/pages/StaffCoiPage').then((m) => ({ default: m.StaffCoiPage })));
const StaffIncidentCommsPage = lazy(() => import('@/pages/StaffIncidentCommsPage').then((m) => ({ default: m.StaffIncidentCommsPage })));
const WinbackUnsubscribePage = lazy(() => import('@/pages/WinbackUnsubscribePage'));
const StaffPmfPage = lazy(() => import('@/pages/StaffPmfPage').then((m) => ({ default: m.StaffPmfPage })));
const StaffTradeVocabPage = lazy(() => import('@/pages/StaffTradeVocabPage').then((m) => ({ default: m.StaffTradeVocabPage })));
const RefundPolicyPage = lazy(() => import('@/pages/RefundPolicyPage').then((m) => ({ default: m.RefundPolicyPage })));
const SlaPage = lazy(() => import('@/pages/SlaPage').then((m) => ({ default: m.SlaPage })));
const AcceptableUsePage = lazy(() => import('@/pages/AcceptableUsePage').then((m) => ({ default: m.AcceptableUsePage })));
const LegalDocPage = lazy(() => import('@/pages/LegalDocPage').then((m) => ({ default: m.LegalDocPage })));
const ResponsibleAiPage = lazy(() => import('@/pages/ResponsibleAiPage').then((m) => ({ default: m.ResponsibleAiPage })));
const MsaPage = lazy(() => import('@/pages/MsaPage').then((m) => ({ default: m.MsaPage })));
const LegalHubPage = lazy(() => import('@/pages/LegalHubPage').then((m) => ({ default: m.LegalHubPage })));
const MsaAcceptancePage = lazy(() => import('@/pages/MsaAcceptancePage').then((m) => ({ default: m.MsaAcceptancePage })));
const AiDisclosurePage = lazy(() => import('@/pages/AiDisclosurePage').then((m) => ({ default: m.AiDisclosurePage })));
const OpenVoiceBenchmarkPage = lazy(() => import('@/pages/OpenVoiceBenchmarkPage').then((m) => ({ default: m.OpenVoiceBenchmarkPage })));
const StaffOpenVoiceBenchmarkPage = lazy(() => import('@/pages/StaffOpenVoiceBenchmarkPage').then((m) => ({ default: m.StaffOpenVoiceBenchmarkPage })));
const TrademarkPolicyPage = lazy(() => import('@/pages/TrademarkPolicyPage').then((m) => ({ default: m.TrademarkPolicyPage })));
const CompanyPage = lazy(() => import('@/pages/CompanyPage').then((m) => ({ default: m.CompanyPage })));
const DmcaPage = lazy(() => import('@/pages/DmcaPage').then((m) => ({ default: m.DmcaPage })));
const VulnerabilityDisclosurePage = lazy(() => import('@/pages/VulnerabilityDisclosurePage').then((m) => ({ default: m.VulnerabilityDisclosurePage })));
const CcpaPage = lazy(() => import('@/pages/CcpaPage').then((m) => ({ default: m.CcpaPage })));
const SmsTermsPage = lazy(() => import('@/pages/SmsTermsPage').then((m) => ({ default: m.SmsTermsPage })));
const DataRequestPage = lazy(() => import('@/pages/DataRequestPage').then((m) => ({ default: m.DataRequestPage })));
const AccessibilityStatementPage = lazy(() => import('@/pages/AccessibilityStatementPage').then((m) => ({ default: m.AccessibilityStatementPage })));
const GdprDpaPage = lazy(() => import('@/pages/GdprDpaPage').then((m) => ({ default: m.GdprDpaPage })));
const FAQPage = lazy(() => import('@/pages/FAQPage').then((m) => ({ default: m.FAQPage })));
const HelpCenterPage = lazy(() => import('@/pages/HelpCenterPage').then((m) => ({ default: m.HelpCenterPage })));
const HelpArticlePage = lazy(() => import('@/pages/HelpArticlePage').then((m) => ({ default: m.HelpArticlePage })));
const HelpPage = lazy(() => import('@/pages/HelpPage').then((m) => ({ default: m.HelpPage })));
const SupportHubPage = lazy(() => import('@/pages/SupportHubPage').then((m) => ({ default: m.SupportHubPage })));
const AboutPage = lazy(() => import('@/pages/about/AboutPage').then((m) => ({ default: m.AboutPage })));
const ManifestoPage = lazy(() => import('@/pages/ManifestoPage').then((m) => ({ default: m.ManifestoPage })));
const LeadershipPage = lazy(() => import('@/pages/LeadershipPage').then((m) => ({ default: m.LeadershipPage })));
const FounderPage = lazy(() => import('@/pages/FounderPage').then((m) => ({ default: m.FounderPage })));
const DeveloperDocsPage = lazy(() => import('@/pages/DeveloperDocsPage').then((m) => ({ default: m.DeveloperDocsPage })));
const BlogIndexPage = lazy(() => import('@/pages/BlogMagazinePage').then((m) => ({ default: m.BlogMagazinePage })));
const BlogArticlePage = lazy(() => import('@/pages/BlogArticlePage').then((m) => ({ default: m.BlogArticlePage })));
const NewsletterConfirmPage = lazy(() =>
  import('@/pages/NewsletterConfirmPage').then((m) => ({ default: m.NewsletterConfirmPage })),
);
const ReportPage = lazy(() => import('@/pages/HomeServiceReportPage').then((m) => ({ default: m.ReportPage })));
const PodcastPage = lazy(() => import('@/pages/PodcastPage').then((m) => ({ default: m.PodcastPage })));
const GlossaryPage = lazy(() => import('@/pages/GlossaryAtlasPage').then((m) => ({ default: m.GlossaryAtlasPage })));
const TestimonialsPage = lazy(() => import('@/pages/TestimonialsPage').then((m) => ({ default: m.TestimonialsPage })));
const ContactPage = lazy(() => import('@/pages/ContactPage').then((m) => ({ default: m.ContactPage })));
const ContactSalesPage = lazy(() => import('@/pages/ContactSalesPage').then((m) => ({ default: m.ContactSalesPage })));
const ServicesPage = lazy(() => import('@/pages/ServicesPage').then((m) => ({ default: m.ServicesPage })));
const FeaturesPage = lazy(() => import('@/pages/FeaturesPage').then((m) => ({ default: m.FeaturesPage })));
const LeadQualificationPage = lazy(() => import('@/pages/LeadQualificationPage').then((m) => ({ default: m.LeadQualificationPage })));
const SmsTextBackPage = lazy(() => import('@/pages/SmsTextBackPage').then((m) => ({ default: m.SmsTextBackPage })));
const WhatsAppInstagramDMPage = lazy(() => import('@/pages/WhatsAppInstagramDMPage').then((m) => ({ default: m.WhatsAppInstagramDMPage })));
const WebhookLogsPage = lazy(() => import('@/pages/WebhookLogsPage').then((m) => ({ default: m.WebhookLogsPage })));
const LiveEscalationPage = lazy(() => import('./pages/LiveEscalationPage').then((m) => ({ default: m.LiveEscalationPage })));
const PlatformPage = lazy(() => import('@/pages/PlatformPage').then((m) => ({ default: m.PlatformPage })));
const ComparePage = lazy(() => import('@/pages/ComparePage').then((m) => ({ default: m.ComparePage })));
const AlternativePage = lazy(() => import('@/pages/AlternativePage').then((m) => ({ default: m.AlternativePage })));
const CompetitorPage = lazy(() => import('@/pages/CompetitorPage').then((m) => ({ default: m.CompetitorPage })));
const SwitchGuidesPage = lazy(() => import('@/pages/SwitchGuidesPage').then((m) => ({ default: m.SwitchGuidesPage })));
const SwitchGuidePage = lazy(() => import('@/pages/SwitchGuidePage').then((m) => ({ default: m.SwitchGuidePage })));
const FeatureMatrixPage = lazy(() => import('@/pages/FeatureMatrixPage').then((m) => ({ default: m.FeatureMatrixPage })));
const AIReceptionistVsHumanPage = lazy(() => import('@/pages/AIReceptionistVsHumanPage').then((m) => ({ default: m.AIReceptionistVsHumanPage })));
const IndustriesPage = lazy(() => import('@/pages/IndustriesPage').then((m) => ({ default: m.IndustriesPage })));
const IndustryPage = lazy(() => import('@/pages/IndustryPage').then((m) => ({ default: m.IndustryPage })));
const UseCasePage = lazy(() => import('@/pages/UseCasePage').then((m) => ({ default: m.UseCasePage })));
const InfoPage = lazy(() => import('@/pages/InfoPage').then((m) => ({ default: m.InfoPage })));
const extra = () => import('@/pages/ExtraPages');
const NewsletterPage = lazy(() => extra().then((m) => ({ default: m.NewsletterPage })));
const WebinarDetailPage = lazy(() => extra().then((m) => ({ default: m.WebinarDetailPage })));
const EventDetailPage = lazy(() => extra().then((m) => ({ default: m.EventDetailPage })));
const CaseStudyDetailPage = lazy(() => extra().then((m) => ({ default: m.CaseStudyDetailPage })));
const PersianHomePage = lazy(() => extra().then((m) => ({ default: m.PersianHomePage })));
const AppearancePage = lazy(() => extra().then((m) => ({ default: m.AppearancePage })));
import { INFO_PAGES } from '@/lib/infoPages';
const LocationsPage = lazy(() => import('@/pages/LocationsPage').then((m) => ({ default: m.LocationsPage })));
const LocationCityPage = lazy(() => import('@/pages/LocationCityPage').then((m) => ({ default: m.LocationCityPage })));
const LocationTradePage = lazy(() => import('@/pages/LocationTradePage').then((m) => ({ default: m.LocationTradePage })));
const DemoPage = lazy(() => import('@/pages/DemoPage').then((m) => ({ default: m.DemoPage })));
const ReschedulePage = lazy(() => import('@/pages/ReschedulePage').then((m) => ({ default: m.ReschedulePage })));
const TrackingPage = lazy(() => import('@/pages/TrackingPage').then((m) => ({ default: m.TrackingPage })));
const TrackingHomePage = lazy(() => import('@/pages/TrackingHomePage').then((m) => ({ default: m.TrackingHomePage })));
const ReviewSubmitPage = lazy(() => import('@/pages/ReviewSubmitPage').then((m) => ({ default: m.ReviewSubmitPage })));
const CustomerExperiencePage = lazy(() => import('@/pages/CustomerExperiencePage').then((m) => ({ default: m.CustomerExperiencePage })));
const SurveysPage = lazy(() => import('@/pages/SurveysPage').then((m) => ({ default: m.SurveysPage })));
const JobSummariesPage = lazy(() => import('@/pages/JobSummariesPage').then((m) => ({ default: m.JobSummariesPage })));
const JobSummaryPublicPage = lazy(() => import('@/pages/JobSummaryPublicPage').then((m) => ({ default: m.JobSummaryPublicPage })));
const WinCardPublicPage = lazy(() => import('@/pages/WinCardPublicPage').then((m) => ({ default: m.WinCardPublicPage })));
const WinCardsPage = lazy(() => import('@/pages/WinCardsPage').then((m) => ({ default: m.WinCardsPage })));
const SurveyResponsePage = lazy(() => import('@/pages/SurveyResponsePage').then((m) => ({ default: m.SurveyResponsePage })));
const PreferencesPage = lazy(() => import('@/pages/PreferencesPage').then((m) => ({ default: m.PreferencesPage })));
const BookingPage = lazy(() => import('@/pages/BookingPage').then((m) => ({ default: m.BookingPage })));
const LandingPagesPage = lazy(() => import('@/pages/LandingPagesPage').then((m) => ({ default: m.LandingPagesPage })));
const PublicLandingPage = lazy(() => import('@/pages/PublicLandingPage').then((m) => ({ default: m.PublicLandingPage })));
const CustomerPortalPage = lazy(() => import('@/pages/CustomerPortalPage').then((m) => ({ default: m.CustomerPortalPage })));
const WalletLandingPage = lazy(() => import('@/pages/WalletLandingPage').then((m) => ({ default: m.WalletLandingPage })));
const WalletPassesPage = lazy(() => import('@/pages/WalletPassesPage').then((m) => ({ default: m.WalletPassesPage })));
const HomeApp = lazy(() => import('@/pages/home/HomeApp').then((m) => ({ default: m.HomeApp })));
const CustomerPortalHistoryPage = lazy(() => import('@/pages/CustomerPortalHistoryPage').then((m) => ({ default: m.CustomerPortalHistoryPage })));
const CustomerPortalInventoryPage = lazy(() => import('@/pages/CustomerPortalInventoryPage').then((m) => ({ default: m.CustomerPortalInventoryPage })));
const EmergencyTriagePage = lazy(() => import('@/pages/EmergencyTriagePage').then((m) => ({ default: m.EmergencyTriagePage })));
const JobRoomPage = lazy(() => import('@/pages/JobRoomPage').then((m) => ({ default: m.JobRoomPage })));
const DiagnosePage = lazy(() => import('@/pages/DiagnosePage').then((m) => ({ default: m.DiagnosePage })));
const NoSurpriseApprovePage = lazy(() => import('@/pages/NoSurpriseApprovePage').then((m) => ({ default: m.NoSurpriseApprovePage })));
const RemoteResolutionRoomPage = lazy(() => import('@/pages/RemoteResolutionRoomPage').then((m) => ({ default: m.RemoteResolutionRoomPage })));
const RemoteResolutionPage = lazy(() => import('@/pages/RemoteResolutionPage').then((m) => ({ default: m.RemoteResolutionPage })));
const CustomerStoriesPage = lazy(() => import('@/pages/CustomerStoriesPage').then((m) => ({ default: m.CustomerStoriesPage })));
const CalculatorPage = lazy(() => import('@/pages/CalculatorLedgerPage').then((m) => ({ default: m.CalculatorLedgerPage })));
const AuditLandingPage = lazy(() => import('@/pages/AuditLandingPage').then((m) => ({ default: m.AuditLandingPage })));
const AuditReportPage = lazy(() => import('@/pages/AuditReportPage').then((m) => ({ default: m.AuditReportPage })));
const AuditUnsubscribePage = lazy(() => import('@/pages/AuditUnsubscribePage').then((m) => ({ default: m.AuditUnsubscribePage })));
const SecurityPage = lazy(() => import('@/pages/SecurityPage').then((m) => ({ default: m.SecurityPage })));
const SecurityWhitepaperPage = lazy(() => import('@/pages/SecurityWhitepaperPage').then((m) => ({ default: m.SecurityWhitepaperPage })));
const StatusPage = lazy(() => import('@/pages/StatusPage').then((m) => ({ default: m.StatusPage })));
const StaffReliabilityPage = lazy(() => import('@/pages/admin/StaffReliabilityPage').then((m) => ({ default: m.StaffReliabilityPage })));
const StaffRouteAuditPage = lazy(() => import('@/pages/admin/StaffRouteAuditPage').then((m) => ({ default: m.StaffRouteAuditPage })));
const StaffFairnessAuditPage = lazy(() => import('@/pages/admin/StaffFairnessAuditPage').then((m) => ({ default: m.StaffFairnessAuditPage })));
const StaffComplianceControlsPage = lazy(() => import('@/pages/admin/StaffComplianceControlsPage').then((m) => ({ default: m.StaffComplianceControlsPage })));
const StaffPolicyApprovalsPage = lazy(() => import('@/pages/admin/StaffPolicyApprovalsPage').then((m) => ({ default: m.StaffPolicyApprovalsPage })));
const StaffAccessReviewPage = lazy(() => import('@/pages/admin/StaffAccessReviewPage').then((m) => ({ default: m.StaffAccessReviewPage })));
const StaffPentestProgramPage = lazy(() => import('@/pages/admin/StaffPentestProgramPage').then((m) => ({ default: m.StaffPentestProgramPage })));
const StaffVoiceObservabilityPage = lazy(() => import('@/pages/admin/StaffVoiceObservabilityPage').then((m) => ({ default: m.StaffVoiceObservabilityPage })));
const OfflinePage = lazy(() => import('@/pages/OfflinePage').then((m) => ({ default: m.OfflinePage })));
import { StatusHostRedirect } from '@/components/status/StatusHostRedirect';
import { PlatformHome, PlatformRedirect } from '@/components/platform/PlatformGate';
const StatusUnsubscribePage = lazy(() => import('@/pages/StatusUnsubscribePage').then((m) => ({ default: m.StatusUnsubscribePage })));
const CaseStudiesPage = lazy(() => import('@/pages/CaseStudiesPage').then((m) => ({ default: m.CaseStudiesPage })));
const ChangelogPage = lazy(() => import('@/pages/changelog/ChangelogPageV2').then((m) => ({ default: m.ChangelogPageV2 })));
const CallScriptsPage = lazy(() => import('@/pages/CallScriptsPage').then((m) => ({ default: m.CallScriptsPage })));
const ShadowModePage = lazy(() => import('@/pages/ShadowModePage').then((m) => ({ default: m.ShadowModePage })));
const AiQualityCenterPage = lazy(() => import('@/pages/AiQualityCenterPage').then((m) => ({ default: m.AiQualityCenterPage })));
const BookingSettingsPage = lazy(() => import('@/pages/BookingSettingsPage').then((m) => ({ default: m.BookingSettingsPage })));
const DashboardBuilderPage = lazy(() => import('@/pages/DashboardBuilderPage').then((m) => ({ default: m.DashboardBuilderPage })));
const PaymentPricingSettingsPage = lazy(() => import('@/pages/PaymentPricingSettingsPage').then((m) => ({ default: m.PaymentPricingSettingsPage })));
const GoogleBookingPage = lazy(() => import('@/pages/GoogleBookingPage').then((m) => ({ default: m.GoogleBookingPage })));
const AgentReadinessPage = lazy(() => import('@/pages/AgentReadinessPage').then((m) => ({ default: m.AgentReadinessPage })));
const AgentReadinessPublicPage = lazy(() => import('@/pages/AgentReadinessPublicPage').then((m) => ({ default: m.AgentReadinessPublicPage })));
const ConsumerAgentPage = lazy(() => import('@/pages/ConsumerAgentPage').then((m) => ({ default: m.ConsumerAgentPage })));
const RoadmapPage = lazy(() => import('@/pages/RoadmapPage').then((m) => ({ default: m.RoadmapPage })));
const DeveloperWebhooksPage = lazy(() => import('@/pages/DeveloperWebhooksPage').then((m) => ({ default: m.DeveloperWebhooksPage })));
const ApiBasicsPage = lazy(() => import('@/pages/ApiBasicsPage').then((m) => ({ default: m.ApiBasicsPage })));
const SearchPage = lazy(() => import('@/pages/SearchPage').then((m) => ({ default: m.SearchPage })));
const NewsPage = lazy(() => import('@/pages/NewsPage').then((m) => ({ default: m.NewsPage })));
const DeveloperCliPage = lazy(() => import('@/pages/DeveloperCliPage').then((m) => ({ default: m.DeveloperCliPage })));
const DevelopersPage = lazy(() => import('@/pages/DevelopersPage').then((m) => ({ default: m.DevelopersPage })));
const PlatformConsolePage = lazy(() => import('@/pages/PlatformConsolePage').then((m) => ({ default: m.PlatformConsolePage })));
const DeveloperChangelogPage = lazy(() => import('@/pages/DeveloperChangelogPage').then((m) => ({ default: m.DeveloperChangelogPage })));
const AccessibilityPage = lazy(() => import('@/pages/AccessibilityPage').then((m) => ({ default: m.AccessibilityPage })));
const AccessibilityConformancePage = lazy(() => import('@/pages/AccessibilityConformancePage').then((m) => ({ default: m.AccessibilityConformancePage })));
const CareersPage = lazy(() => import('@/pages/CareersPage').then((m) => ({ default: m.CareersPage })));
const CareerPostingPage = lazy(() => import('@/pages/CareerPostingPage').then((m) => ({ default: m.CareerPostingPage })));
const HiringPage = lazy(() => import('@/pages/admin/HiringPage').then((m) => ({ default: m.HiringPage })));
const CulturePage = lazy(() => import('@/pages/CulturePage').then((m) => ({ default: m.CulturePage })));
const PressPage = lazy(() => import('@/pages/PressPage').then((m) => ({ default: m.PressPage })));
const DevColorsPage = lazy(() => import('@/pages/DevColorsPage').then((m) => ({ default: m.DevColorsPage })));
const BrandGuidelinesPage = lazy(() => import('@/pages/brand/BrandPage').then((m) => ({ default: m.BrandPage })));
const PartnersPage = lazy(() => import('@/pages/PartnersPage').then((m) => ({ default: m.PartnersPage })));
const QuickstartsPage = lazy(() => import('@/pages/QuickstartsPage').then((m) => ({ default: m.QuickstartsPage })));
const AffiliatePage = lazy(() => import('@/pages/AffiliateProgramPage').then((m) => ({ default: m.AffiliateProgramPage })));
const PartnerApplyPage = lazy(() => import('@/pages/PartnerApplyPage').then((m) => ({ default: m.PartnerApplyPage })));
const PartnerPortalDashboardPage = lazy(() => import('@/pages/PartnerPortalDashboardPage').then((m) => ({ default: m.PartnerPortalDashboardPage })));
const PartnerPortalReferralsPage = lazy(() => import('@/pages/PartnerPortalReferralsPage').then((m) => ({ default: m.PartnerPortalReferralsPage })));
const PartnerPortalResourcesPage = lazy(() => import('@/pages/PartnerPortalResourcesPage').then((m) => ({ default: m.PartnerPortalResourcesPage })));
const PartnerPortalCertificationPage = lazy(() => import('@/pages/PartnerPortalCertificationPage').then((m) => ({ default: m.PartnerPortalCertificationPage })));
const PartnerPortalTierPage = lazy(() => import('@/pages/PartnerPortalTierPage').then((m) => ({ default: m.PartnerPortalTierPage })));
const PartnerPortalStatementsPage = lazy(() => import('@/pages/PartnerPortalStatementsPage').then((m) => ({ default: m.PartnerPortalStatementsPage })));
const PartnerCertificatePage = lazy(() => import('@/pages/PartnerCertificatePage').then((m) => ({ default: m.PartnerCertificatePage })));
const PartnerReferralRedirectPage = lazy(() => import('@/pages/PartnerReferralRedirectPage').then((m) => ({ default: m.PartnerReferralRedirectPage })));
const PartnerApplicationsAdminPage = lazy(() => import('@/pages/admin/PartnerApplicationsAdminPage').then((m) => ({ default: m.PartnerApplicationsAdminPage })));
const ReferralPage = lazy(() => import('@/pages/ReferralPage').then((m) => ({ default: m.ReferralPage })));
const BetaProgramPage = lazy(() => import('@/pages/BetaProgramPage').then((m) => ({ default: m.BetaProgramPage })));
const WebinarsPage = lazy(() => import('@/pages/WebinarsPage').then((m) => ({ default: m.WebinarsPage })));
const ResourcesPage = lazy(() => import('@/pages/ResourcesPage').then((m) => ({ default: m.ResourcesPage })));
const ResourcePage = lazy(() => import('@/pages/ResourcePage').then((m) => ({ default: m.ResourcePage })));
const EventsPage = lazy(() => import('@/pages/EventsPage').then((m) => ({ default: m.EventsPage })));
const SharedStatementPage = lazy(() => import('@/pages/SharedStatementPage').then((m) => ({ default: m.SharedStatementPage })));
const CustomerRoiPage = lazy(() => import('@/pages/CustomerRoiPage').then((m) => ({ default: m.CustomerRoiPage })));
const SystemRequirementsPage = lazy(() => import('@/pages/SystemRequirementsPage').then((m) => ({ default: m.SystemRequirementsPage })));
const MaintenancePage = lazy(() => import('@/pages/MaintenancePage').then((m) => ({ default: m.MaintenancePage })));
const CustomerDetailPage = lazy(() => import('@/pages/CustomerDetailPage').then((m) => ({ default: m.CustomerDetailPage })));
const FeedbackPage = lazy(() => import('@/pages/FeedbackPage').then((m) => ({ default: m.FeedbackPage })));
const MyFeedbackPage = lazy(() => import('@/pages/MyFeedbackPage').then((m) => ({ default: m.MyFeedbackPage })));
const StaffFeedbackPage = lazy(() => import('@/pages/admin/StaffFeedbackPage').then((m) => ({ default: m.StaffFeedbackPage })));
const StaffAiIncidentsPage = lazy(() => import('@/pages/admin/StaffAiIncidentsPage').then((m) => ({ default: m.StaffAiIncidentsPage })));
const StaffTransparencyPage = lazy(() => import('@/pages/admin/StaffTransparencyPage').then((m) => ({ default: m.StaffTransparencyPage })));
const TransparencyPage = lazy(() => import('@/pages/TransparencyPage').then((m) => ({ default: m.TransparencyPage })));
const DataPromisePage = lazy(() => import('@/pages/DataPromisePage').then((m) => ({ default: m.DataPromisePage })));
const StaffMarketplaceVettingPage = lazy(() => import('@/pages/admin/StaffMarketplaceVettingPage').then((m) => ({ default: m.StaffMarketplaceVettingPage })));
const StaffRatingDisputesPage = lazy(() => import('@/pages/FeatureUnavailablePage').then((m) => ({ default: m.FeatureUnavailablePage })));
const StaffContentReportsPage = lazy(() => import('@/pages/admin/StaffContentReportsPage').then((m) => ({ default: m.StaffContentReportsPage })));
const TechnicianProfilePage = lazy(() => import('@/pages/TechnicianProfilePage').then((m) => ({ default: m.TechnicianProfilePage })));
const NotificationsPage = lazy(() => import('@/pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const CrmSyncPage = lazy(() => import('@/pages/CrmSyncPage').then((m) => ({ default: m.CrmSyncPage })));
const SalesPipelinePage = lazy(() => import('@/pages/SalesPipelinePage').then((m) => ({ default: m.SalesPipelinePage })));
const NetSuiteSyncPage = lazy(() => import('@/pages/NetSuiteSyncPage').then((m) => ({ default: m.NetSuiteSyncPage })));
const SageIntacctSyncPage = lazy(() => import('@/pages/SageIntacctSyncPage').then((m) => ({ default: m.SageIntacctSyncPage })));
const XeroSyncPage = lazy(() => import('@/pages/XeroSyncPage'));
const AccountingHubPage = lazy(() => import('@/pages/AccountingHubPage').then((m) => ({ default: m.AccountingHubPage })));
const AccountingSyncPage = lazy(() => import('@/pages/AccountingSyncPage').then((m) => ({ default: m.AccountingSyncPage })));
const PropertyManagementPage = lazy(() => import('@/pages/PropertyManagementPage').then((m) => ({ default: m.PropertyManagementPage })));
const CustomFieldsPage = lazy(() => import('@/pages/CustomFieldsPage').then((m) => ({ default: m.CustomFieldsPage })));
const ExportsPage = lazy(() => import('@/pages/ExportsPage').then((m) => ({ default: m.ExportsPage })));
const SettingsPage = lazy(() => import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const SecuritySettingsPage = lazy(() => import('@/pages/SecuritySettingsPage').then((m) => ({ default: m.SecuritySettingsPage })));
const EnterpriseSecurityPage = lazy(() => import('@/pages/EnterpriseSecurityPage').then((m) => ({ default: m.EnterpriseSecurityPage })));
const DataGovernancePage = lazy(() => import('@/pages/DataGovernanceHubPage').then((m) => ({ default: m.DataGovernanceHubPage })));
const AiSecurityCenterPage = lazy(() => import('@/pages/AiSecurityCenterPage').then((m) => ({ default: m.AiSecurityCenterPage })));
const SsoLoginPage = lazy(() => import('@/pages/SsoLoginPage').then((m) => ({ default: m.SsoLoginPage })));
const ReliabilityPage = lazy(() => import('@/pages/ReliabilityPage').then((m) => ({ default: m.ReliabilityPage })));
const AccountPage = lazy(() => import('@/pages/AccountPage').then((m) => ({ default: m.AccountPage })));
const NavigationCenterPage = lazy(() => import('@/pages/NavigationCenterPage').then((m) => ({ default: m.NavigationCenterPage })));
const ApiKeysPage = lazy(() => import('@/pages/ApiKeysPage').then((m) => ({ default: m.ApiKeysPage })));
const VoicePlatformPage = lazy(() => import('@/pages/VoicePlatformPage').then((m) => ({ default: m.VoicePlatformPage })));
const InspectionReportsPage = lazy(() => import('@/pages/InspectionReportsPage').then((m) => ({ default: m.InspectionReportsPage })));
const InspectionChecklistsPage = lazy(() => import('@/pages/InspectionChecklistsPage').then((m) => ({ default: m.InspectionChecklistsPage })));
const PayerClaimsPage = lazy(() => import('@/pages/PayerClaimsPage').then((m) => ({ default: m.PayerClaimsPage })));
const FindingsPackagesPage = lazy(() => import('@/pages/FindingsPackagesPage').then((m) => ({ default: m.FindingsPackagesPage })));
const InHomeSalesPage = lazy(() => import('@/pages/InHomeSalesPage').then((m) => ({ default: m.InHomeSalesPage })));
const SalesPresentationPage = lazy(() => import('@/pages/SalesPresentationPage').then((m) => ({ default: m.SalesPresentationPage })));
const FindingsPackagePublicPage = lazy(() => import('@/pages/FindingsPackagePublicPage').then((m) => ({ default: m.FindingsPackagePublicPage })));
const ReputationPage = lazy(() => import('@/pages/ReputationPage').then((m) => ({ default: m.ReputationPage })));
const ReviewShieldPage = lazy(() => import('@/pages/ReviewShieldPage'));
const ListingsPage = lazy(() => import('@/pages/ListingsPage').then((m) => ({ default: m.ListingsPage })));
const InspectionReportPublicPage = lazy(() => import('@/pages/InspectionReportPublicPage').then((m) => ({ default: m.InspectionReportPublicPage })));
const EmailSettingsPage = lazy(() => import('@/pages/EmailSettingsPage').then((m) => ({ default: m.EmailSettingsPage })));
const ApiUsagePage = lazy(() => import('@/pages/ApiUsagePage').then((m) => ({ default: m.ApiUsagePage })));
const WebhookDeliveriesPage = lazy(() => import('@/pages/WebhookDeliveriesPage').then((m) => ({ default: m.WebhookDeliveriesPage })));
const OAuthAppsPage = lazy(() => import('@/pages/OAuthAppsPage').then((m) => ({ default: m.OAuthAppsPage })));
const DeveloperHubPage = lazy(() => import('@/pages/DeveloperHubPage').then((m) => ({ default: m.DeveloperHubPage })));
const SmsCompliancePage = lazy(() => import('@/pages/SmsCompliancePage').then((m) => ({ default: m.SmsCompliancePage })));
const AuditLogPage = lazy(() => import('@/pages/AuditLogPage').then((m) => ({ default: m.AuditLogPage })));
const SensitiveAccessPage = lazy(() => import('@/pages/SensitiveAccessPage').then((m) => ({ default: m.SensitiveAccessPage })));
const AccountActivityPage = lazy(() => import('@/pages/AccountActivityPage'));
const EmailPreviewPage = lazy(() => import('@/pages/dev/EmailPreviewPage'));
const SiemStreamingPage = lazy(() => import('@/pages/SiemStreamingPage').then((m) => ({ default: m.SiemStreamingPage })));
const RegionalPacksSettingsPage = lazy(() => import('@/pages/RegionalPacksSettingsPage').then((m) => ({ default: m.RegionalPacksSettingsPage })));
const IndustryRegionPacksPage = lazy(() => import('@/pages/IndustryRegionPacksPage').then((m) => ({ default: m.IndustryRegionPacksPage })));
const AcquisitionsPage = lazy(() => import('@/pages/AcquisitionsPage').then((m) => ({ default: m.AcquisitionsPage })));
const DealDeskPage = lazy(() => import('@/pages/DealDeskPage').then((m) => ({ default: m.DealDeskPage })));
const AcquisitionDetailPage = lazy(() => import('@/pages/AcquisitionDetailPage').then((m) => ({ default: m.AcquisitionDetailPage })));
const MaWorkspacePage = lazy(() => import('@/pages/MaWorkspacePage').then((m) => ({ default: m.MaWorkspacePage })));
const AssistantPersonaPage = lazy(() => import('@/pages/AssistantPersonaPage').then((m) => ({ default: m.AssistantPersonaPage })));
const VoiceStudioPage = lazy(() => import('@/pages/VoiceStudioPage').then((m) => ({ default: m.VoiceStudioPage })));
const AiDisclosureLedgerPage = lazy(() => import('@/pages/AiDisclosureLedgerPage').then((m) => ({ default: m.AiDisclosureLedgerPage })));
const BrandingSettingsPage = lazy(() => import('@/pages/BrandingSettingsPage').then((m) => ({ default: m.BrandingSettingsPage })));
const PortalStudioPage = lazy(() => import('@/pages/PortalStudioPage').then((m) => ({ default: m.PortalStudioPage })));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));
const WhatsNewPage = lazy(() => import('@/pages/WhatsNewPage').then((m) => ({ default: m.WhatsNewPage })));
const ThankYouPage = lazy(() => import('@/pages/ThankYouPage').then((m) => ({ default: m.ThankYouPage })));
const ServerErrorPage = lazy(() => import('@/pages/ServerErrorPage').then((m) => ({ default: m.ServerErrorPage })));
const BadgePage = lazy(() => import('@/pages/BadgePage').then((m) => ({ default: m.BadgePage })));
const TrustBadgeVerifyPage = lazy(() => import('@/pages/TrustBadgeVerifyPage').then((m) => ({ default: m.TrustBadgeVerifyPage })));
const TrustBadgeSettingsPage = lazy(() => import('@/pages/TrustBadgeSettingsPage').then((m) => ({ default: m.TrustBadgeSettingsPage })));
const IntegrationsHubPage = lazy(() => import('@/pages/IntegrationsHubPage').then((m) => ({ default: m.IntegrationsHubPage })));
const IntegrationDetailPage = lazy(() => import('@/pages/IntegrationDetailPage').then((m) => ({ default: m.IntegrationDetailPage })));
const ComplianceStatusPage = lazy(() => import('@/pages/ComplianceStatusPage').then((m) => ({ default: m.ComplianceStatusPage })));
const AnalyticsPage = lazy(() => import('@/pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));
const CommandCenterPage = lazy(() => import('@/pages/CommandCenterPage').then((m) => ({ default: m.CommandCenterPage })));
const PhoneNumbersPage = lazy(() => import('@/pages/PhoneNumbersPage').then((m) => ({ default: m.PhoneNumbersPage })));
const NumberReputationPage = lazy(() => import('@/pages/NumberReputationPage').then((m) => ({ default: m.NumberReputationPage })));
const UsageDashboardPage = lazy(() => import('@/pages/UsageDashboardPage').then((m) => ({ default: m.UsageDashboardPage })));
const SitemapPage = lazy(() => import('@/pages/SitemapPage').then((m) => ({ default: m.SitemapPage })));
const EnterprisePage = lazy(() => import('@/pages/EnterprisePage').then((m) => ({ default: m.EnterprisePage })));
const MarketplacePage = lazy(() => import('@/pages/MarketplacePage').then((m) => ({ default: m.MarketplacePage })));
const SdksPage = lazy(() => import('@/pages/SdksPage').then((m) => ({ default: m.SdksPage })));
const PromiseTrackerPage = lazy(() => import('@/pages/PromiseTrackerPage').then((m) => ({ default: m.PromiseTrackerPage })));
const ConversationIntelligencePage = lazy(() => import('@/pages/ConversationIntelligencePage').then((m) => ({ default: m.ConversationIntelligencePage })));
const TasksPage = lazy(() => import('@/pages/TasksPage').then((m) => ({ default: m.TasksPage })));
const OperatingCadencePage = lazy(() => import('@/pages/OperatingCadencePage').then((m) => ({ default: m.OperatingCadencePage })));
const TeamChatPage = lazy(() => import('@/pages/TeamChatPage').then((m) => ({ default: m.TeamChatPage })));
const SandboxPage = lazy(() => import('@/pages/SandboxPage').then((m) => ({ default: m.SandboxPage })));
const ApiReferencePage = lazy(() => import('@/pages/ApiReferencePage').then((m) => ({ default: m.ApiReferencePage })));
const CoachingReportsPage = lazy(() => import('@/pages/CoachingReportsPage').then((m) => ({ default: m.CoachingReportsPage })));
const InviteAcceptPage = lazy(() => import('@/pages/InviteAcceptPage').then((m) => ({ default: m.InviteAcceptPage })));
const LoadingDemo = import.meta.env.DEV ? lazy(() => import('@/pages/dev/LoadingDemo')) : null; // dev-only
const DesignSystemPage = import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEV_STATES === 'true' ? lazy(() => import('@/pages/dev/DesignSystemPage')) : null; // dev-only
const DEV_PAGES_ON = import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEV_STATES === 'true';
const StatesPage = DEV_PAGES_ON ? lazy(() => import('@/pages/dev/StatesPage')) : null; // dev-only
const DocumentsGalleryPage = DEV_PAGES_ON ? lazy(() => import('@/pages/dev/DocumentsGalleryPage')) : null; // dev-only
const TokensPreview = DEV_PAGES_ON ? lazy(() => import('@/pages/TokensPreview').then((m) => ({ default: m.TokensPreview }))) : null; // dev-only
const InterpreterPlayground = import.meta.env.DEV ? lazy(() => import('@/pages/dev/InterpreterPlayground')) : null; // dev-only

const AppMovePage = lazy(() => import('@/pages/AppMovePage'));
const DownloadPage = lazy(() => import('@/pages/DownloadPage'));
function RouteLoadingFallback() {
  return <RouteFallback variant="app" immediate />;
}

function AppRoutes() {
  const { pathname } = useLocation();
  const { session } = useAuth();
  const shellOn = Boolean(session) && shouldHostDashboardShell(pathname);
  return (
    <HostGate>
    <DashboardShellSwitch enabled={shellOn} fallback={<RouteLoadingFallback />}>
    <Suspense fallback={<RouteLoadingFallback />}>
      <GoogleOneTap />
      <PlatformRedirect />
      <RouteGovernance />
      <Routes>
        {LoadingDemo && <Route path="/dev/loading" element={<Suspense fallback={<RouteFallback />}><LoadingDemo /></Suspense>} />}
        {DesignSystemPage && <Route path="/dev/design-system" element={<Suspense fallback={<RouteFallback />}><DesignSystemPage /></Suspense>} />}
        {StatesPage && <Route path="/dev/states" element={<Suspense fallback={<RouteFallback />}><StatesPage /></Suspense>} />}
        {DocumentsGalleryPage && <Route path="/dev/documents" element={<Suspense fallback={<RouteFallback />}><DocumentsGalleryPage /></Suspense>} />}
        {TokensPreview && <Route path="/dev/tokens" element={<Suspense fallback={<RouteFallback />}><TokensPreview /></Suspense>} />}
       {InterpreterPlayground && <Route path="/dev/interpreter" element={<Suspense fallback={<RouteFallback />}><InterpreterPlayground /></Suspense>} />}
                <Route path="/" element={<PlatformHome fallback={<HomeTargetGate><HomePage /></HomeTargetGate>}><PlatformConsolePage /></PlatformHome>} />
        <Route path="/login" element={<LoginPage />} />
        {/*
          /forgot-password and /reset-password are intentionally plain,
          unprotected routes — never wrapped in <ProtectedRoute>. In
          particular /reset-password must render for visitors with no
          session at all (that's the normal case for a password reset) and
          must never bounce to /login or /dashboard. See
          src/pages/ResetPasswordPage.tsx for the recovery-token handling.
        */}
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/app-move" element={<AppMovePage />} />
        <Route path="/download" element={<DownloadPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/mfa" element={<MfaChallengePage />} />
        <Route path="/legal/accept" element={<ProtectedRoute><Suspense fallback={<PageLoader />}><LegalReacceptancePage /></Suspense></ProtectedRoute>} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/onboarding" element={<Navigate to="/dashboard/sarah" replace />} />
        <Route path="/dashboard/sarah" element={<ProtectedRoute><SarahKnowledgePage /></ProtectedRoute>} />
        <Route path="/dashboard/sarah/studio" element={<StaffRoute><SarahStudioSpecPage /></StaffRoute>} />
        <Route path="/onboarding/manual" element={<OnboardingWizard />} />
        <Route path="/onboarding/concierge" element={<OnboardingConciergePage />} />
        <Route path="/onboarding/classic" element={<OnboardingPage />} />
        <Route path="/onboarding/plan" element={<ProtectedRoute><PlanStepPage /></ProtectedRoute>} />
        <Route path="/checkout" element={<ProtectedRoute><Suspense fallback={<PageLoader />}><EmbeddedCheckoutPage /></Suspense></ProtectedRoute>} />
        <Route path="/onboarding/first-call" element={<ProtectedRoute><PlanStepGate><FirstCallPage /></PlanStepGate></ProtectedRoute>} />
        <Route path="/welcome-setup" element={<ProtectedRoute><WelcomeQualifyPage /></ProtectedRoute>} />
        <Route path="/onboarding-guide" element={<OnboardingGuidePage />} />
        <Route path="/academy" element={<AcademyHubPage />} />
        <Route path="/academy/certificate" element={<AcademyCertificatePage />} />
        <Route path="/community" element={<CommunityPage />} />
        <Route path="/ambassador" element={<AmbassadorPage />} />
        <Route path="/staff/packs" element={<StaffRoute><StaffPacksPage /></StaffRoute>} />
        <Route path="/staff/web-vitals" element={<StaffRoute><StaffWebVitalsPage /></StaffRoute>} />
        <Route path="/staff/code-quality" element={<StaffRoute><StaffCodeQualityPage /></StaffRoute>} />
        <Route path="/staff/community-moderation" element={<StaffRoute><CommunityModerationPage /></StaffRoute>} />
        <Route path="/staff/dispute-ratio" element={<StaffRoute><StaffDisputeRatioPage /></StaffRoute>} />
        <Route path="/staff/legal-terms" element={<StaffRoute><StaffLegalTermsPage /></StaffRoute>} />
        <Route path="/staff/mfa-policy" element={<StaffRoute><StaffMfaPolicyPage /></StaffRoute>} />
        <Route path="/staff/privacy-requests" element={<StaffRoute><StaffPrivacyRequestsPage /></StaffRoute>} />
        <Route path="/staff/pricing-governance" element={<StaffRoute><StaffPricingGovernancePage /></StaffRoute>} />
        <Route path="/staff/data-rights" element={<StaffRoute><StaffDataRightsPage /></StaffRoute>} />
        <Route path="/staff/assistant-gaps" element={<StaffRoute><StaffAssistantGapsPage /></StaffRoute>} />
        <Route path="/staff/abuse" element={<StaffRoute><StaffAbusePage /></StaffRoute>} />
        <Route path="/staff/customer-health" element={<StaffRoute><StaffCustomerHealthPage /></StaffRoute>} />
        <Route path="/staff/churn-risk" element={<StaffRoute><Suspense fallback={<PageLoader />}><StaffChurnRiskPage /></Suspense></StaffRoute>} />
        <Route path="/staff/partner-commissions" element={<StaffRoute><Suspense fallback={<PageLoader />}><StaffPartnerCommissionsPage /></Suspense></StaffRoute>} />
        <Route path="/staff/partner-payouts" element={<StaffRoute><Suspense fallback={<PageLoader />}><StaffPartnerPayoutsPage /></Suspense></StaffRoute>} />
        <Route path="/staff/mdf" element={<StaffRoute><Suspense fallback={<PageLoader />}><StaffMdfPage /></Suspense></StaffRoute>} />
        <Route path="/staff/price-book" element={<StaffRoute><Suspense fallback={<PageLoader />}><StaffPriceBookPage /></Suspense></StaffRoute>} />
        <Route path="/staff/partner-tiers" element={<StaffRoute><Suspense fallback={<PageLoader />}><StaffPartnerTiersPage /></Suspense></StaffRoute>} />
        <Route path="/staff/vendor-register" element={<StaffRoute><Suspense fallback={<PageLoader />}><StaffVendorRegisterPage /></Suspense></StaffRoute>} />
        <Route
          path="/staff/support-inbox"
          element={
            <StaffRoute>
              <SupportInboxPage />
            </StaffRoute>
          }
        />
<Route
  path="/staff/margins"
  element={
    <StaffRoute>
      <Suspense fallback={<PageLoader />}>
        <StaffMarginsPage />
      </Suspense>
    </StaffRoute>
  }
/>
        <Route path="/staff/trust-admin" element={<StaffRoute><StaffTrustAdminPage /></StaffRoute>} />
        <Route path="/staff/territories" element={<StaffRoute><StaffTerritoriesPage /></StaffRoute>} />
        <Route path="/staff/churn-save" element={<StaffRoute><StaffChurnSavePage /></StaffRoute>} />
        <Route path="/staff/renewals" element={<StaffRoute><StaffRenewalsPage /></StaffRoute>} />
        <Route path="/staff/telemarketing-registrations" element={<StaffRoute><StaffTelemarketingRegistrationsPage /></StaffRoute>} />
        <Route path="/staff/telecom-providers" element={<StaffRoute><StaffTelecomProvidersPage /></StaffRoute>} />
        <Route path="/staff/partner-programmes" element={<StaffRoute><StaffPartnerProgrammesPage /></StaffRoute>} />
        <Route path="/staff/vendor-register" element={<StaffRoute><StaffVendorRegisterPage /></StaffRoute>} />
        <Route path="/staff/contract-commitments" element={<StaffRoute><StaffContractCommitmentsPage /></StaffRoute>} />
        <Route path="/staff/enterprise-risks" element={<StaffRoute><StaffEnterpriseRisksPage /></StaffRoute>} />
        <Route path="/staff/contracts" element={<StaffRoute><StaffContractsPage /></StaffRoute>} />
        <Route path="/staff/change-calendar" element={<StaffRoute><StaffChangeCalendarPage /></StaffRoute>} />
        <Route path="/dashboard/design-system" element={<StaffRoute><DesignSystemDocsPage /></StaffRoute>} />
        <Route path="/staff/offboarding" element={<StaffRoute><StaffOffboardingPage /></StaffRoute>} />
        <Route path="/staff/coi" element={<StaffRoute><StaffCoiPage /></StaffRoute>} />
        <Route path="/staff/incident-comms" element={<StaffRoute><StaffIncidentCommsPage /></StaffRoute>} />
        <Route path="/staff/pmf" element={<StaffRoute><StaffPmfPage /></StaffRoute>} />
        <Route path="/staff/trade-vocabulary" element={<StaffRoute><StaffTradeVocabPage /></StaffRoute>} />
        <Route path="/staff/open-voice-benchmark" element={<StaffRoute><StaffOpenVoiceBenchmarkPage /></StaffRoute>} />
        <Route path="/staff/value-scoreboard" element={<StaffRoute><StaffValueScoreboardPage /></StaffRoute>} />
        <Route path="/staff/founder-kpis" element={<StaffRoute><StaffFounderKpisPage /></StaffRoute>} />
<Route path="/staff/company-kpis" element={<StaffRoute><Suspense fallback={<PageLoader />}><StaffCompanyKpisPage /></Suspense></StaffRoute>} />
<Route path="/staff/unit-economics" element={<StaffRoute><Suspense fallback={<PageLoader />}><StaffUnitEconomicsPage /></Suspense></StaffRoute>} />
        <Route path="/staff/investor-update" element={<StaffRoute><StaffInvestorUpdatePage /></StaffRoute>} />
        <Route path="/staff/activation" element={<StaffRoute><StaffActivationFunnelPage /></StaffRoute>} />
        <Route path="/staff/win-loss" element={<StaffRoute><StaffWinLossPage /></StaffRoute>} />
        <Route path="/staff/decision-log" element={<StaffRoute><StaffDecisionLogPage /></StaffRoute>} />
        <Route path="/staff/sales-pipeline" element={<StaffRoute><StaffSalesPipelinePage /></StaffRoute>} />
        <Route path="/staff/customer-references" element={<StaffRoute><StaffCustomerReferencesPage /></StaffRoute>} />
        <Route path="/staff/corporate-data-room" element={<StaffRoute><StaffCorporateDataRoomPage /></StaffRoute>} />
        <Route path="/staff/cap-table" element={<StaffRoute><StaffCapTablePage /></StaffRoute>} />
        <Route path="/staff/competitor-watch" element={<StaffRoute><StaffCompetitorWatchPage /></StaffRoute>} />
        <Route path="/staff/results-plan" element={<StaffRoute><StaffResultsPlanPage /></StaffRoute>} />
        <Route path="/staff/invoice-outcomes" element={<StaffRoute><StaffInvoiceOutcomesPage /></StaffRoute>} />
        <Route
          path="/staff/partners"
          element={
            <StaffRoute>
              <PartnerApplicationsAdminPage />
            </StaffRoute>
          }
        />
        <Route
          path="/staff/console"
          element={
            <StaffRoute>
              <StaffConsolePage />
            </StaffRoute>
          }
        />
        <Route
          path="/staff/customers"
          element={
            <StaffRoute>
              <StaffCustomersPage />
            </StaffRoute>
          }
        />
        <Route
          path="/staff/evidence-partners"
          element={
            <StaffRoute>
              <EvidencePartnersAdminPage />
            </StaffRoute>
          }
        />
        <Route
          path="/staff/reliability"
          element={
            <StaffRoute>
              <Suspense fallback={<PageLoader />}>
                <StaffReliabilityPage />
              </Suspense>
            </StaffRoute>
          }
        />
<Route path="/staff/route-audit" element={<StaffRoute><Suspense fallback={<PageLoader />}><StaffRouteAuditPage /></Suspense></StaffRoute>} />
        <Route
          path="/staff/fairness-audit"
          element={
            <StaffRoute>
              <Suspense fallback={<PageLoader />}>
                <StaffFairnessAuditPage />
              </Suspense>
            </StaffRoute>
          }
        />
        <Route
          path="/staff/compliance-controls"
          element={
            <StaffRoute>
              <Suspense fallback={<PageLoader />}>
                <StaffComplianceControlsPage />
              </Suspense>
            </StaffRoute>
          }
        />
        <Route
          path="/staff/compliance-policies"
          element={
            <StaffRoute>
              <Suspense fallback={<PageLoader />}>
                <StaffPolicyApprovalsPage />
              </Suspense>
            </StaffRoute>
          }
        />
        <Route
          path="/staff/access-review"
          element={
            <StaffRoute>
              <Suspense fallback={<PageLoader />}>
                <StaffAccessReviewPage />
              </Suspense>
            </StaffRoute>
          }
        />
        <Route
          path="/staff/pentest-program"
          element={
            <StaffRoute>
              <Suspense fallback={<PageLoader />}>
                <StaffPentestProgramPage />
              </Suspense>
            </StaffRoute>
          }
        />
        <Route
          path="/staff/voice-observability"
          element={
            <StaffRoute>
              <Suspense fallback={<PageLoader />}>
                <StaffVoiceObservabilityPage />
              </Suspense>
            </StaffRoute>
          }
        />
        <Route
          path="/dashboard/hiring"
          element={
            <StaffRoute>
              <HiringPage />
            </StaffRoute>
          }
        />
<Route
  path="/staff/usage"
  element={
    <StaffRoute>
      <Suspense fallback={<PageLoader />}>
        <StaffUsagePage />
      </Suspense>
    </StaffRoute>
  }
/>
<Route
  path="/staff/nexus"
  element={
    <StaffRoute>
      <Suspense fallback={<PageLoader />}>
        <StaffNexusPage />
      </Suspense>
    </StaffRoute>
  }
/>
        <Route
          path="/staff/feature-flags"
          element={
            <StaffRoute>
              <FeatureFlagsAdminPage />
            </StaffRoute>
          }
        />
        <Route
          path="/staff/growth"
          element={
            <StaffRoute>
              <Suspense fallback={<PageLoader />}>
                <GrowthAnalyticsPage />
              </Suspense>
            </StaffRoute>
          }
        />
        <Route path="/staff/entitlements" element={<StaffRoute><EntitlementsAdminPage /></StaffRoute>} />
        <Route path="/staff/release-safety" element={<StaffRoute><ReleaseSafetyAdminPage /></StaffRoute>} />
        <Route
  path="/dev/emails"
  element={
    <ProtectedRoute>
      <EmailPreviewPage />
    </ProtectedRoute>
  }
/>
                <Route
          path="/staff/pilots"
          element={
            <StaffRoute>
              <PilotManagementPage />
            </StaffRoute>
          }
        />
        <Route path="/staff/design-partners" element={<StaffRoute><DesignPartnersPage /></StaffRoute>} />
        <Route path="/staff/research" element={<StaffRoute><ResearchInsightsPage /></StaffRoute>} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/cookies" element={<CookiePolicyPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/dpa" element={<DpaPage />} />
        <Route path="/subprocessors" element={<SubprocessorsPage />} />
        <Route path="/refund-policy" element={<RefundPolicyPage />} />
        <Route path="/sla" element={<SlaPage />} />
        <Route path="/acceptable-use-policy" element={<AcceptableUsePage />} />
        <Route path="/call-recording-consent" element={<LegalDocPage slug="call-recording-consent" />} />
        <Route path="/data-retention" element={<LegalDocPage slug="data-retention" />} />
        <Route path="/billing-terms" element={<LegalDocPage slug="billing-terms" />} />
        <Route path="/disclaimer" element={<LegalDocPage slug="disclaimer" />} />
        <Route path="/limitation-of-liability" element={<LegalDocPage slug="limitation-of-liability" />} />
        <Route path="/intellectual-property" element={<LegalDocPage slug="intellectual-property" />} />
        <Route path="/incident-response" element={<LegalDocPage slug="incident-response" />} />
        <Route path="/export-control" element={<LegalDocPage slug="export-control" />} />
        <Route path="/responsible-ai" element={<ResponsibleAiPage />} />
        <Route path="/msa" element={<MsaPage />} />
        <Route path="/ai-disclosure" element={<AiDisclosurePage />} />
        <Route path="/open-voice-benchmark" element={<OpenVoiceBenchmarkPage />} />
        <Route path="/benchmarks" element={<Navigate to="/open-voice-benchmark" replace />} />
        <Route path="/network" element={<NetworkPage />} />
        <Route path="/trademark-policy" element={<TrademarkPolicyPage />} />
        <Route path="/legal/company" element={<CompanyPage />} />
        <Route path="/legal" element={<LegalHubPage />} />
        <Route path="/legal/msa-acceptance" element={<ProtectedRoute><MsaAcceptancePage /></ProtectedRoute>} />
        <Route path="/dmca" element={<DmcaPage />} />
        <Route path="/vulnerability-disclosure" element={<VulnerabilityDisclosurePage />} />
        <Route path="/ccpa" element={<CcpaPage />} />
        <Route path="/sms-terms" element={<SmsTermsPage />} />
        <Route path="/data-request" element={<DataRequestPage />} />
        <Route path="/speak-up" element={<SpeakUpPage />} />
        <Route path="/accessibility-statement" element={<AccessibilityStatementPage />} />
        <Route path="/gdpr-dpa" element={<GdprDpaPage />} />
        <Route path="/impressum" element={<ImpressumPage />} />
        <Route path="/faq" element={<FAQPage />} />
        <Route path="/help" element={<HelpCenterPage />} />
        <Route path="/help/:slug" element={<HelpArticlePage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/manifesto" element={<ManifestoPage />} />
        <Route path="/leadership" element={<LeadershipPage />} />
        <Route path="/founder" element={<FounderPage />} />
        <Route path="/docs" element={<DeveloperDocsPage />} />
        <Route path="/blog" element={<BlogIndexPage />} />
        <Route path="/state-of-home-service-calls" element={<StateOfCallsReportPage />} />
        <Route path="/cost-index" element={<CostIndexPage />} />
        <Route path="/blog/category/:slug" element={<BlogIndexPage />} />
        <Route path="/blog/:slug" element={<BlogArticlePage />} />
        <Route path="/newsletter/confirm" element={<NewsletterConfirmPage mode="confirm" />} />
        <Route path="/newsletter/unsubscribe" element={<NewsletterConfirmPage mode="unsubscribe" />} />
        <Route path="/dashboard/reputation" element={<ReputationPage />} />
        <Route path="/dashboard/review-shield" element={<ReviewShieldPage />} />
        <Route path="/dashboard/listings" element={<ListingsPage />} />
        <Route path="/report" element={<ReportPage />} />
        <Route path="/podcast" element={<PodcastPage />} />
        <Route path="/glossary" element={<GlossaryPage />} />
        <Route path="/testimonials" element={<TestimonialsPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/contact-sales" element={<ContactSalesPage />} />
        <Route path="/error" element={<ServerErrorPage />} />
        <Route path="/services" element={<ServicesPage />} />
        <Route path="/solutions" element={<ServicesPage />} />
        <Route path="/features" element={<FeaturesPage />} />
        <Route path="/features/lead-qualification" element={<LeadQualificationPage />} />
        <Route path="/features/sms-text-back" element={<SmsTextBackPage />} />
        <Route path="/features/whatsapp-instagram-dm" element={<WhatsAppInstagramDMPage />} />
        <Route path="/features/live-escalation" element={<LiveEscalationPage />} />
        <Route path="/platform" element={<PlatformPage />} />
        <Route path="/compare" element={<ComparePage />} />
        <Route path="/compare/matrix" element={<FeatureMatrixPage />} />
        <Route path="/compare/:slug" element={<CompetitorPage />} />
        <Route path="/alternatives/:competitor" element={<AlternativePage />} />
        <Route path="/agent-readiness" element={<AgentReadinessPublicPage />} />
        <Route path="/switch" element={<SwitchGuidesPage />} />
        <Route path="/switch/:slug" element={<SwitchGuidePage />} />
        <Route path="/ai-receptionist-vs-human-receptionist" element={<AIReceptionistVsHumanPage />} />
        <Route path="/industries" element={<IndustriesPage />} />
        <Route path="/industries/:slug" element={<IndustryPage />} />
        <Route path="/use-cases/:slug" element={<UseCasePage />} />
        {INFO_PAGES.map((p) => (
          <Route key={p.path} path={p.path} element={<InfoPage key={p.path} page={p} />} />
        ))}
        <Route path="/locations" element={<LocationsPage />} />
        <Route path="/locations/:city" element={<LocationCityPage />} />
        <Route path="/locations/:city/:trade" element={<LocationTradePage />} />
        <Route path="/pricing" element={<PricingPage />} />
        <Route path="/how-we-verify" element={<HowWeVerifyPage />} />
        <Route path="/methodology/outcome-verification" element={<MethodologyPage />} />
        <Route path="/enterprise" element={<EnterprisePage />} />
        <Route path="/marketplace" element={<MarketplacePage />} />
        <Route path="/sdks" element={<SdksPage />} />
        <Route path="/sandbox" element={<SandboxPage />} />
        <Route path="/developers/webhooks" element={<DeveloperWebhooksPage />} />
        <Route path="/developers/api-basics" element={<ApiBasicsPage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/news" element={<NewsPage />} />
        <Route path="/developers/cli" element={<DeveloperCliPage />} />
        <Route path="/developers" element={<DevelopersPage />} />
        <Route path="/developers/api-reference" element={<ApiReferencePage />} />
        <Route path="/developers/quickstarts" element={<QuickstartsPage />} />
        <Route path="/developers/changelog" element={<DeveloperChangelogPage />} />
        <Route path="/demo" element={<DemoPage />} />
        <Route path="/review/:token" element={<ReviewSubmitPage />} />
        <Route path="/reschedule/:token" element={<ReschedulePage />} />
        <Route path="/claim/:token" element={<BackfillClaimPage />} />
        <Route path="/track/:token" element={<TrackingPage />} />
        <Route path="/project/:token" element={<ProjectProgressPage />} />
        <Route path="/track" element={<TrackingHomePage />} />
        <Route path="/lien-waiver/:token" element={<PublicLienWaiverPage />} />
        <Route path="/review/:token" element={<ReviewSubmitPage />} />
        <Route path="/s/:token" element={<SurveyResponsePage />} />
        <Route path="/preferences/:token" element={<PreferencesPage />} />
        <Route path="/book/:slug" element={<BookingPage />} />
        <Route path="/track/:token" element={<TrackingPage />} />
        <Route path="/review/:token" element={<ReviewSubmitPage />} />
        <Route path="/dashboard/call-scripts" element={<ProtectedRoute><CallScriptsPage /></ProtectedRoute>} />
        <Route path="/dashboard/shadow-mode" element={<ProtectedRoute><ShadowModePage /></ProtectedRoute>} />
        <Route path="/dashboard/ai-quality" element={<ProtectedRoute><AiQualityCenterPage /></ProtectedRoute>} />
        <Route path="/dashboard/site-sketches" element={<ProtectedRoute><SiteSketchesPage /></ProtectedRoute>} />
        <Route path="/dashboard/site-sketches/new" element={<ProtectedRoute><SiteSketchEditorPage /></ProtectedRoute>} />
        <Route path="/dashboard/site-sketches/:id" element={<ProtectedRoute><SiteSketchEditorPage /></ProtectedRoute>} />
        <Route path="/dashboard/field-evidence" element={<ProtectedRoute><FieldEvidencePage /></ProtectedRoute>} />
        <Route path="/dashboard/pay-by-bank" element={<ProtectedRoute><PayByBankPage /></ProtectedRoute>} />
        <Route path="/dashboard/weekly-scorecard" element={<ProtectedRoute><WeeklyScorecardPage /></ProtectedRoute>} />
        <Route path="/dashboard/phone-payments" element={<ProtectedRoute><PhonePaymentsPage /></ProtectedRoute>} />
        <Route path="/dashboard/ai-disclosure-ledger" element={<ProtectedRoute><AiDisclosureLedgerPage /></ProtectedRoute>} />
        <Route path="/dashboard/technician-retention" element={<ProtectedRoute><TechnicianRetentionPage /></ProtectedRoute>} />
        <Route path="/dashboard/voice-platform" element={<ProtectedRoute><VoicePlatformPage /></ProtectedRoute>} />
        <Route path="/dashboard/booking-settings" element={<ProtectedRoute><BookingSettingsPage /></ProtectedRoute>} />
        <Route path="/dashboard/dashboard-builder" element={<ProtectedRoute><DashboardBuilderPage /></ProtectedRoute>} />
        <Route path="/dashboard/payment-pricing" element={<ProtectedRoute><PaymentPricingSettingsPage /></ProtectedRoute>} />
        <Route path="/dashboard/google-booking" element={<ProtectedRoute><GoogleBookingPage /></ProtectedRoute>} />
        <Route path="/dashboard/agent-readiness" element={<ProtectedRoute><AgentReadinessPage /></ProtectedRoute>} />
        <Route path="/dashboard/consumer-agent" element={<ProtectedRoute><ConsumerAgentPage /></ProtectedRoute>} />
        <Route path="/lp/:slug" element={<PublicLandingPage />} />
        <Route path="/m/:code" element={<MailerRedirectPage />} />
        <Route path="/ack/:token" element={<AckEscalationPage />} />
        <Route path="/w/:token" element={<WalletLandingPage />} />
        <Route path="/portal/:token" element={<CustomerPortalPage />} />
        <Route path="/job-board/offer/:token" element={<JobBoardOfferPage />} />
        <Route path="/portal/:token/history" element={<CustomerPortalHistoryPage />} />
        <Route path="/portal/:token/inventory" element={<CustomerPortalInventoryPage />} />
        <Route path="/home/*" element={<HomeApp />} />
        <Route path="/verified/:token" element={<VerifiedServicePage />} />
        <Route path="/guarantee/:token" element={<ServiceGuaranteePublicPage />} />
        <Route path="/outcome/:token" element={<OutcomeVerifyPage />} />
        <Route path="/join/:planSlug" element={<JoinMembershipPage />} />
        <Route path="/financing/:token" element={<FinancingOfferPage />} />
        <Route path="/verify/technician/:token" element={<PublicTechnicianPassportPage />} />
        <Route path="/verify/reputation/:id" element={<PublicReputationCredentialPage />} />
        <Route path="/verify/home/:token" element={<PublicHomePassportPage />} />
        <Route path="/verify/photo/:token" element={<PublicPhotoEvidencePage />} />
        <Route path="/e/:code" element={<PublicEquipmentPassportPage />} />
        <Route path="/t/:token" element={<PublicTagPage />} />
        <Route path="/warranty/register" element={<WarrantyRegisterPage />} />
        <Route path="/protection/:token" element={<PublicProtectionPlanPage />} />
        <Route path="/change-order/:token" element={<PublicChangeOrderPage />} />
        <Route path="/h/:code" element={<PublicHomePassportCodePage />} />
        <Route path="/passport/share/:token" element={<PublicHomePassportSharePage />} />
        <Route path="/emergency/:token" element={<EmergencyTriagePage />} />
        <Route path="/service/:token" element={<JobRoomPage />} />
        <Route path="/approve/:token" element={<NoSurpriseApprovePage />} />
        <Route path="/resolve/:token" element={<RemoteResolutionRoomPage />} />
        <Route path="/live/:token" element={<VideoSessionRoomPage />} />
        <Route path="/dashboard/video-sessions" element={<ProtectedRoute><VideoSessionsPage /></ProtectedRoute>} />
        <Route path="/dashboard/settings/voice" element={<ProtectedRoute><VoiceSettingsPage /></ProtectedRoute>} />
        <Route path="/diagnose/:token" element={<DiagnosePage />} />
        <Route path="/calculator" element={<CalculatorPage />} />
        <Route path="/audit" element={<AuditLandingPage />} />
        <Route path="/audit/unsubscribe/:ut" element={<AuditUnsubscribePage />} />
        <Route path="/audit/share/:token" element={<AuditReportPage shared />} />
        <Route path="/audit/:token" element={<AuditReportPage />} />
        <Route path="/security" element={<SecurityPage />} />
        <Route path="/security/whitepaper" element={<SecurityWhitepaperPage />} />
        <Route path="/transparency" element={<TransparencyPage />} />
        <Route path="/data-promise" element={<DataPromisePage />} />
        <Route path="/trust" element={<PublicTrustCenterPage />} />
        <Route path="/insights" element={<InsightsPublicPage />} />
        <Route path="/trust/compliance" element={<ComplianceStatusPage />} />
        <Route path="/fair-sale-promise" element={<FairSalePromisePage />} />
        <Route path="/cancel-contract" element={<RescissionPublicPage />} />
        <Route path="/trust/security" element={<SecurityPortalPage />} />
        <Route path="/integrations" element={<IntegrationsHubPage />} />
        <Route path="/integrations/:slug" element={<IntegrationDetailPage />} />
        <Route path="/offline" element={<OfflinePage />} />
        <Route path="/status" element={<StatusHostRedirect><StatusPage /></StatusHostRedirect>} />
        <Route path="/status/unsubscribe" element={<StatusHostRedirect><StatusUnsubscribePage /></StatusHostRedirect>} />
        <Route path="/email/unsubscribe/:token" element={<EmailUnsubscribePage />} />
        <Route path="/winback/unsubscribe/:token" element={<WinbackUnsubscribePage />} />
        <Route path="/maintenance" element={<MaintenancePage />} />
        <Route path="/case-studies" element={<CaseStudiesPage />} />
        <Route path="/case-studies/:slug" element={<CaseStudyDetailPage />} />
        <Route path="/newsletter" element={<NewsletterPage />} />
        <Route path="/webinars/:slug" element={<WebinarDetailPage />} />
        <Route path="/events/:slug" element={<EventDetailPage />} />
        <Route path="/fa" element={<PersianHomePage />} />
        <Route path="/dashboard/appearance" element={<ProtectedRoute><AppearancePage /></ProtectedRoute>} />
        <Route path="/customers" element={<CustomersPage />} />
        <Route path="/customers" element={<CustomerStoriesPage />} />
        <Route path="/changelog" element={<ChangelogPage />} />
        <Route path="/roadmap" element={<RoadmapPage />} />
        <Route path="/accessibility" element={<AccessibilityPage />} />
        <Route path="/accessibility/conformance" element={<AccessibilityConformancePage />} />
        <Route path="/careers" element={<CareersPage />} />
        <Route path="/careers/:slug" element={<CareerPostingPage />} />
        <Route path="/talent" element={<TalentBoardPage />} />
        <Route path="/talent/jobs/:slug" element={<TalentJobPage />} />
        <Route path="/talent/reference/:token" element={<TalentReferencePage />} />
        <Route path="/talent/me" element={<ProtectedRoute><TalentWorkerPage /></ProtectedRoute>} />
        <Route path="/culture" element={<CulturePage />} />
        <Route path="/press" element={<PressPage />} />
        <Route path="/brand" element={<BrandGuidelinesPage />} />
        {import.meta.env.DEV && <Route path="/dev/colors" element={<DevColorsPage />} />}
        <Route path="/partners" element={<PartnersPage />} />
        <Route path="/pay-result" element={<PaymentResultPage />} />
        <Route path="/thank-you" element={<ThankYouPage />} />
        <Route path="/pay/:token" element={<PublicPaymentPage />} />
        <Route path="/protect/:token" element={<Suspense fallback={<PageLoader />}><ProtectPage /></Suspense>} />
        <Route path="/pay-share/:token" element={<SplitPayerPayPage />} />
        <Route path="/affiliate" element={<AffiliatePage />} />
        <Route path="/referral" element={<ReferralPage />} />
        <Route path="/r/:code" element={<PartnerReferralRedirectPage />} />
        <Route path="/partner-portal/apply" element={<PartnerApplyPage />} />
        <Route path="/partner-portal/certificate" element={<PartnerCertificatePage />} />
        <Route
          path="/partner-portal"
          element={
            <PartnerRoute>
              <PartnerPortalDashboardPage />
            </PartnerRoute>
          }
        />
        <Route
          path="/partner-portal/referrals"
          element={
            <PartnerRoute>
              <PartnerPortalReferralsPage />
            </PartnerRoute>
          }
        />
        <Route
          path="/partner-portal/resources"
          element={
            <PartnerRoute>
              <PartnerPortalResourcesPage />
            </PartnerRoute>
          }
        />
        <Route
          path="/partner-portal/certification"
          element={
            <PartnerRoute>
              <PartnerPortalCertificationPage />
            </PartnerRoute>
          }
        />
        <Route
          path="/partner-portal/tier"
          element={
            <PartnerRoute>
              <PartnerPortalTierPage />
            </PartnerRoute>
          }
        />
        <Route
          path="/partner-portal/statements"
          element={
            <PartnerRoute>
              <PartnerPortalStatementsPage />
            </PartnerRoute>
          }
        />
        <Route path="/beta" element={<BetaProgramPage />} />
        <Route path="/webinars" element={<WebinarsPage />} />
        <Route path="/resources" element={<ResourcesPage />} />
        <Route path="/resources/:slug" element={<ResourcePage />} />
        <Route path="/events" element={<EventsPage />} />
        <Route path="/roi" element={<CustomerRoiPage />} />
        <Route path="/shared/value" element={<SharedStatementPage />} />
        <Route path="/system-requirements" element={<SystemRequirementsPage />} />
        <Route path="/badge" element={<BadgePage />} />
        <Route path="/verify/:orgSlug" element={<TrustBadgeVerifyPage />} />
        <Route path="/sitemap" element={<SitemapPage />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
            <QualificationGate>
              <PlanStepGate>
                <DashboardPage />
              </PlanStepGate>
            </QualificationGate>
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/analytics"
          element={
            <ProtectedRoute>
              <AnalyticsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/support"
          element={
            <ProtectedRoute>
              <SupportTicketsPage />
            </ProtectedRoute>
          }
        />
        <Route path="/dashboard/activation" element={<ProtectedRoute><ActivationScorecardPage /></ProtectedRoute>} />
        <Route
          path="/dashboard/getting-started"
          element={
            <ProtectedRoute>
              <GettingStartedPage />
            </ProtectedRoute>
          }
        />
<Route
  path="/dashboard/success"
  element={
    <ProtectedRoute>
      <SuccessCenterPage />
    </ProtectedRoute>
  }
/>
                <Route
          path="/dashboard/command-center"
          element={
            <ProtectedRoute>
              <CommandCenterPage />
            </ProtectedRoute>
          }
        />
        <Route
  path="/dashboard/phone-numbers"
  element={
    <ProtectedRoute>
      <PhoneNumbersPage />
    </ProtectedRoute>
  }
/>
        <Route
          path="/dashboard/phone-numbers/reputation"
          element={
            <ProtectedRoute>
              <NumberReputationPage />
            </ProtectedRoute>
          }
        />
                <Route
          path="/dashboard/usage"
          element={
            <ProtectedRoute>
              <UsageDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route path="/dashboard/feedback/mine" element={<ProtectedRoute><MyFeedbackPage /></ProtectedRoute>} />
        <Route path="/staff/feedback" element={<StaffRoute><Suspense fallback={<PageLoader />}><StaffFeedbackPage /></Suspense></StaffRoute>} />
        <Route path="/staff/ai-incidents" element={<StaffRoute><Suspense fallback={<PageLoader />}><StaffAiIncidentsPage /></Suspense></StaffRoute>} />
        <Route path="/staff/transparency" element={<StaffRoute><Suspense fallback={<PageLoader />}><StaffTransparencyPage /></Suspense></StaffRoute>} />
        <Route path="/staff/marketplace-vetting" element={<StaffRoute><Suspense fallback={<PageLoader />}><StaffMarketplaceVettingPage /></Suspense></StaffRoute>} />
        <Route path="/staff/rating-disputes" element={<StaffRoute><Suspense fallback={<PageLoader />}><StaffRatingDisputesPage /></Suspense></StaffRoute>} />
        <Route path="/staff/content-reports" element={<StaffRoute><Suspense fallback={<PageLoader />}><StaffContentReportsPage /></Suspense></StaffRoute>} />
        <Route
          path="/dashboard/feedback"
          element={
            <ProtectedRoute>
              <FeedbackPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/notifications"
          element={
            <ProtectedRoute>
              <NotificationsPage />
            </ProtectedRoute>
          }
        />
  <Route
    path="/dashboard/crm-sync"
    element={
      <ProtectedRoute>
        <CrmSyncPage />
      </ProtectedRoute>
    }
  />
  <Route
    path="/dashboard/sales-pipeline"
    element={
      <ProtectedRoute>
        <Suspense fallback={<PageLoader />}>
          <SalesPipelinePage />
        </Suspense>
      </ProtectedRoute>
    }
  />
    <Route
    path="/dashboard/netsuite"
    element={
      <ProtectedRoute>
        <NetSuiteSyncPage />
      </ProtectedRoute>
    }
  />
<Route
  path="/dashboard/sage-intacct"
  element={
    <ProtectedRoute>
      <SageIntacctSyncPage />
    </ProtectedRoute>
  }
/>
<Route path="/dashboard/xero" element={<XeroSyncPage />} />
<Route path="/dashboard/reports/metrics" element={<ProtectedRoute><ReportsMetricsPage /></ProtectedRoute>} />
<Route path="/dashboard/reports/builder" element={<ProtectedRoute><ReportsPage /></ProtectedRoute>} />
<Route path="/dashboard/money-front" element={<ProtectedRoute><MoneyFrontPage /></ProtectedRoute>} />
<Route
  path="/dashboard/multi-entity"
  element={
    <ProtectedRoute>
      <MultiEntityAccountingPage />
    </ProtectedRoute>
  }
/>
  <Route path="/dashboard/accounting" element={<ProtectedRoute><AccountingHubPage /></ProtectedRoute>} />
  <Route path="/dashboard/accounting/:provider" element={<ProtectedRoute><AccountingSyncPage /></ProtectedRoute>} />
    <Route
    path="/dashboard/property-management"
    element={
      <ProtectedRoute>
        <PropertyManagementPage />
      </ProtectedRoute>
    }
  />
  <Route
    path="/dashboard/custom-fields"
    element={
      <ProtectedRoute>
        <CustomFieldsPage />
      </ProtectedRoute>
    }
  />
  <Route
    path="/dashboard/exports"
    element={
      <ProtectedRoute>
        <ExportsPage />
      </ProtectedRoute>
    }
  />
    <Route
    path="/dashboard/bi-export"
    element={
      <ProtectedRoute>
        <BiExportPage />
      </ProtectedRoute>
    }
  />
        <Route
          path="/dashboard/settings"
          element={
            <ProtectedRoute>
              <SettingsHubPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/account"
          element={
            <ProtectedRoute>
              <AccountPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/settings/account"
          element={
            <ProtectedRoute>
              <SettingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/tasks"
          element={
            <ProtectedRoute>
              <TasksPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/cadence"
          element={
            <ProtectedRoute>
              <OperatingCadencePage />
            </ProtectedRoute>
          }
        />
<Route
  path="/dashboard/team-chat"
  element={
    <ProtectedRoute>
      <TeamChatPage />
    </ProtectedRoute>
  }
/>
        <Route
          path="/dashboard/promises"
          element={
            <ProtectedRoute>
              <PromiseTrackerPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/conversations"
          element={
            <ProtectedRoute>
              <ConversationIntelligencePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/switching-shield"
          element={
            <ProtectedRoute>
              <SwitchingShieldPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/service-recovery"
          element={
            <ProtectedRoute>
              <ServiceRecoveryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/property-vision"
          element={
            <ProtectedRoute>
              <PropertyVisionPage />
            </ProtectedRoute>
          }
        />
        <Route
  path="/dashboard/self-healing"
  element={
    <ProtectedRoute>
      <SelfHealingPage />
    </ProtectedRoute>
  }
/>
        <Route
          path="/dashboard/regulation-graph"
          element={
            <ProtectedRoute>
              <TemporalRegulationPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/procurement"
          element={
            <ProtectedRoute>
              <ProcurementPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/flywheel"
          element={
            <ProtectedRoute>
              <CompoundingFlywheelPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/adaptive-diagnostics"
          element={
            <ProtectedRoute>
              <AdaptiveDiagnosticsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/live-ops"
          element={
            <ProtectedRoute>
              <LiveOpsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/live-calls"
          element={
            <ProtectedRoute>
              <LiveCallsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/mass-incidents"
          element={
            <ProtectedRoute>
              <MassIncidentsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/predictive-failure"
          element={
            <ProtectedRoute>
              <PredictiveFailurePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/preventive-maintenance"
          element={
            <ProtectedRoute>
              <PreventiveMaintenanceCommandCenterPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/verification-network"
          element={
            <ProtectedRoute>
              <VerificationNetworkPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/physical-economy-network"
          element={
            <ProtectedRoute>
              <PhysicalEconomyNetworkPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/data-exchange"
          element={
            <ProtectedRoute>
              <ServiceDataExchangePage />
            </ProtectedRoute>
          }
        />
<Route
  path="/dashboard/payment-protection"
  element={
    <ProtectedRoute>
      <PaymentProtectionPage />
    </ProtectedRoute>
  }
/>
        <Route
          path="/dashboard/immune-system"
          element={
            <ProtectedRoute>
              <BusinessImmuneSystemPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/settings/activity"
          element={
            <ProtectedRoute>
              <AccountActivityPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/settings/security"
          element={
            <ProtectedRoute>
              <SecuritySettingsPage />
            </ProtectedRoute>
          }
        />
<Route
  path="/dashboard/settings/sessions"
  element={
    <ProtectedRoute>
      <SessionsPage />
    </ProtectedRoute>
  }
/>
        <Route
          path="/dashboard/settings/locations"
          element={
            <ProtectedRoute>
              <LocationsSettingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/settings/audit-log"
          element={
            <ProtectedRoute>
              <AuditLogPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/settings/access-history"
          element={
            <ProtectedRoute>
              <SensitiveAccessPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/settings/siem-streaming"
          element={
            <ProtectedRoute>
              <SiemStreamingPage />
            </ProtectedRoute>
          }
        />
        <Route path="/dashboard/packs" element={<ProtectedRoute><IndustryRegionPacksPage /></ProtectedRoute>} />
        <Route
          path="/dashboard/language-center"
          element={
            <ProtectedRoute>
              <LanguageCenterPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/interpreter"
          element={
            <ProtectedRoute>
              <InterpreterSettingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/settings/regional-packs"
          element={
            <ProtectedRoute>
              <RegionalPacksSettingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/deals"
          element={
            <ProtectedRoute>
              <DealDeskPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/acquisitions"
          element={
            <ProtectedRoute>
              <AcquisitionsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/ma-workspace"
          element={
            <ProtectedRoute>
              <MaWorkspacePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/acquisitions/:id"
          element={
            <ProtectedRoute>
              <AcquisitionDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/settings/enterprise-security"
          element={
            <ProtectedRoute>
              <EnterpriseSecurityPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/settings/data-governance"
          element={
            <ProtectedRoute>
              <DataGovernancePage />
            </ProtectedRoute>
          }
        />
        <Route path="/dashboard/trust-pack" element={<ProtectedRoute><TrustPackPage /></ProtectedRoute>} />
        <Route
          path="/dashboard/security-center"
          element={
            <ProtectedRoute>
              <AiSecurityCenterPage />
            </ProtectedRoute>
          }
        />
        <Route path="/dashboard/developer-hub" element={<ProtectedRoute><DeveloperHubPage /></ProtectedRoute>} />
        <Route path="/sso-login" element={<SsoLoginPage />} />
                <Route
          path="/dashboard/settings/api-keys"
          element={
            <ProtectedRoute>
              <ApiKeysPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/inspection-reports"
          element={
            <ProtectedRoute>
              <InspectionReportsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/payer-claims"
          element={
            <ProtectedRoute>
              <PayerClaimsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/inspection-checklists"
          element={
            <ProtectedRoute>
              <InspectionChecklistsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/inspection-reports/:id"
          element={
            <ProtectedRoute>
              <InspectionReportsPage />
            </ProtectedRoute>
          }
        />
         <Route
         path="/dashboard/job-summaries"
        element={
        <ProtectedRoute>
          <JobSummariesPage />
        </ProtectedRoute>
        }
        />
        <Route
          path="/dashboard/findings"
          element={
            <ProtectedRoute>
              <FindingsPackagesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/findings/:id"
          element={
            <ProtectedRoute>
              <FindingsPackagesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/win-cards"
          element={
            <ProtectedRoute>
              <WinCardsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/sales"
          element={
            <ProtectedRoute>
              <InHomeSalesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/sales/present/:id"
          element={
            <ProtectedRoute>
              <SalesPresentationPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/settings/email"
          element={
            <ProtectedRoute>
              <EmailSettingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/settings/api-usage"
          element={
            <ProtectedRoute>
              <ApiUsagePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/webhook-deliveries"
          element={
            <ProtectedRoute>
              <WebhookDeliveriesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/settings/oauth-apps"
          element={
            <ProtectedRoute>
              <OAuthAppsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/settings/sms-compliance"
          element={
            <ProtectedRoute>
              <SmsCompliancePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/landing-pages"
          element={
            <ProtectedRoute>
              <LandingPagesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/reliability"
          element={
            <ProtectedRoute>
              <ReliabilityPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/settings/voice-studio"
          element={
            <ProtectedRoute>
              <VoiceStudioPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/settings/assistant"
          element={
            <ProtectedRoute>
              <AssistantPersonaPage />
            </ProtectedRoute>
          }
        />
<Route
  path="/dashboard/portal-studio"
  element={
    <ProtectedRoute>
      <PortalStudioPage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/settings/branding"
  element={
    <ProtectedRoute>
      <BrandingSettingsPage />
    </ProtectedRoute>
  }
/>
        <Route
          path="/dashboard/call-review"
          element={
            <ProtectedRoute>
              <CallReviewPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/calls"
          element={
            <ProtectedRoute>
              <CallsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/calls/:id"
          element={
            <ProtectedRoute>
              <CallDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/inbox"
          element={
            <ProtectedRoute>
              <UnifiedInboxPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/settings/rich-messaging"
          element={
            <ProtectedRoute>
              <RichMessagingSettingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/settings/messaging-channels"
          element={
            <ProtectedRoute>
              <MessagingChannelsSettingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/goals"
          element={
            <ProtectedRoute>
              <GoalOrchestratorPage />
            </ProtectedRoute>
          }
        />
                <Route
          path="/dashboard/coaching-reports"
          element={
            <ProtectedRoute>
              <CoachingReportsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/decision-engine"
          element={
            <ProtectedRoute>
              <BusinessDecisionEnginePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/quality-board"
          element={
            <ProtectedRoute>
              <QualityBoardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/chief-of-staff"
          element={
            <ProtectedRoute>
              <ChiefOfStaffPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/ask-vireek"
          element={
            <ProtectedRoute>
              <AskVireekPage />
            </ProtectedRoute>
          }
        />
<Route
  path="/dashboard/leaderboard"
  element={
    <ProtectedRoute>
      <TechnicianLeaderboardPage />
    </ProtectedRoute>
  }
/>
        <Route
          path="/dashboard/csr-desk"
          element={
            <ProtectedRoute>
              <CsrDeskPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/causal-simulator"
          element={
            <ProtectedRoute>
              <CausalWorldSimulatorPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/parts-market"
          element={
            <ProtectedRoute>
              <PartsMarketPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/parts-intelligence"
          element={
            <ProtectedRoute>
              <PartsIntelligencePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/supply-intelligence"
          element={
            <ProtectedRoute>
              <SupplyIntelligencePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/supplier-intelligence"
          element={
            <ProtectedRoute>
              <SupplierIntelligencePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/procurement-network"
          element={
            <ProtectedRoute>
              <ProcurementNetworkPage />
            </ProtectedRoute>
          }
        />
        <Route path="/supplier-portal/apply" element={<SupplierRoute requireSupplier={false}><SupplierApplyPage /></SupplierRoute>} />
        <Route path="/supplier-portal" element={<SupplierRoute><SupplierPortalPage /></SupplierRoute>} />
        <Route
          path="/staff/procurement-network"
          element={
            <StaffRoute>
              <StaffProcurementNetworkPage />
            </StaffRoute>
          }
        />
        <Route
          path="/dashboard/supply-chain-outcomes"
          element={
            <ProtectedRoute>
              <SupplyChainOutcomePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/outcome-assurance"
          element={
            <ProtectedRoute>
              <OutcomeAssurancePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/outcome-cases"
          element={
            <ProtectedRoute>
              <OutcomeProofPage />
            </ProtectedRoute>
          }
        />
        <Route
  path="/dashboard/outcome-network"
  element={
    <ProtectedRoute>
      <OutcomeIntelligenceNetworkPage />
    </ProtectedRoute>
  }
/>
        <Route
          path="/dashboard/truck-roll"
          element={
            <ProtectedRoute>
              <TruckRollEliminationPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/evidence-marketplace"
          element={
            <ProtectedRoute>
              <EvidenceMarketplacePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/service-guarantee"
          element={
            <ProtectedRoute>
              <ServiceGuaranteePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/continuous-improvement"
          element={
            <ProtectedRoute>
              <ContinuousImprovementPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/learning-compiler"
          element={
            <ProtectedRoute>
              <LearningCompilerPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/test-mode"
          element={
            <ProtectedRoute>
              <TestModePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/operations-sandbox"
          element={
            <ProtectedRoute>
              <OperationsSandboxPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/operations-loop"
          element={
            <ProtectedRoute>
              <OperationsLoopPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/pricing-flywheel"
          element={
            <ProtectedRoute>
              <PricingFlywheelPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/identity-learner"
          element={
            <ProtectedRoute>
              <IdentityLearnerPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/regret-console"
          element={
            <ProtectedRoute>
              <RegretConsolePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/business-scientist"
          element={
            <ProtectedRoute>
              <BusinessScientistPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/field-scientist"
          element={
            <ProtectedRoute>
              <FieldScientistPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/operating-model"
          element={
            <ProtectedRoute>
              <SelfEvolvingModelPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/decision-debt"
          element={
            <ProtectedRoute>
              <DecisionDebtPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/operations-center"
          element={
            <ProtectedRoute>
              <OperationsCenterPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/decision-ledger"
          element={
            <ProtectedRoute>
              <DecisionLedgerPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/outcome-pricing"
          element={
            <ProtectedRoute>
              <OutcomePricingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/trust-layer"
          element={
            <ProtectedRoute>
              <CustomerTrustLayerPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/service-graph"
          element={
            <ProtectedRoute>
              <ServiceGraphPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/data-fabric"
          element={
            <ProtectedRoute>
              <DataFabricPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/entropy"
          element={
            <ProtectedRoute>
              <OperationalEntropyPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/digital-twin"
          element={
            <ProtectedRoute>
              <BusinessDigitalTwinPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/world-model"
          element={
            <ProtectedRoute>
              <BusinessWorldModelPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/reality"
          element={
            <ProtectedRoute>
              <BusinessRealityPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/data-quality"
          element={
            <ProtectedRoute>
              <DataQualityCenterPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/exit-readiness"
          element={
            <ProtectedRoute>
              <ExitReadinessPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/sidecar"
          element={
            <ProtectedRoute>
              <SidecarPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/identity"
          element={
            <ProtectedRoute>
              <BusinessIdentityPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/revenue-map"
          element={
            <ProtectedRoute>
              <InvisibleRevenueMapPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/cash-flow"
          element={
            <ProtectedRoute>
              <CashFlowForecastPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/business-forecast"
          element={
            <ProtectedRoute>
              <BusinessForecastPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/cash-flow-war-room"
          element={
            <ProtectedRoute>
              <CashFlowWarRoomPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/bank-intelligence"
          element={
            <ProtectedRoute>
              <BankIntelligencePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/regional-demand"
          element={
            <ProtectedRoute>
              <RegionalDemandPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/price-accuracy"
          element={
            <ProtectedRoute>
              <PriceAccuracyPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/price-playbook"
          element={
            <ProtectedRoute>
              <PricePolicyPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/contradictions"
          element={
            <ProtectedRoute>
              <BusinessContradictionsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/counterfactuals"
          element={
            <ProtectedRoute>
              <CounterfactualLibraryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/org-memory"
          element={
            <ProtectedRoute>
              <OrganizationalMemoryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/causal-roi"
          element={
            <ProtectedRoute>
              <CausalRoiAttributionPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/reality-engine"
          element={
            <ProtectedRoute>
              <CounterfactualRealityEnginePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/causal-chains"
          element={
            <ProtectedRoute>
              <CausalChainsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/receivables"
          element={
            <ProtectedRoute>
              <ReceivablesIntelligencePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/revenue-radar"
          element={
            <ProtectedRoute>
              <RevenueRadarPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/disputes"
          element={
            <ProtectedRoute>
              <DisputesPage />
            </ProtectedRoute>
          }
        />
<Route
  path="/dashboard/collections"
  element={
    <ProtectedRoute>
      <CollectionsPage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/statements"
  element={
    <ProtectedRoute>
      <CustomerStatementsPage />
    </ProtectedRoute>
  }
/>
        <Route
          path="/dashboard/revenue-causality"
          element={
            <ProtectedRoute>
              <RevenueCausalityGraphPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/invoicing"
          element={
            <ProtectedRoute>
              <InvoicesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/invoicing/:id"
          element={
            <ProtectedRoute>
              <InvoiceDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/tax"
          element={
            <ProtectedRoute>
              <TaxCenterPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/quickbooks"
          element={
            <ProtectedRoute>
              <QuickBooksSyncPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/community"
          element={
            <ProtectedRoute>
              <CommunityForumPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/community/:threadId"
          element={
            <ProtectedRoute>
              <CommunityThreadPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/knowledge-capture"
          element={
            <ProtectedRoute>
              <KnowledgeCapturePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/negative-knowledge"
          element={
            <ProtectedRoute>
              <NegativeKnowledgeStorePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/account-health"
          element={
            <ProtectedRoute>
              <AccountHealthPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/imports"
          element={
            <ProtectedRoute>
              <ImportsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/migration"
          element={
            <ProtectedRoute>
              <MigrationChecklistPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/learn"
          element={
            <ProtectedRoute>
              <LearnPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/hours-audit"
          element={
            <ProtectedRoute>
              <HoursAuditPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/hidden-technician"
          element={
            <ProtectedRoute>
              <HiddenTechnicianPage />
            </ProtectedRoute>
          }
        />
         <Route
          path="/dashboard/feedback-analytics"
          element={
            <ProtectedRoute>
              <FeedbackAnalyticsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/failure-atlas"
          element={
            <ProtectedRoute>
              <FailureAtlasPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/commitments"
          element={
            <ProtectedRoute>
              <CommitmentGraphPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/reflexes"
          element={
            <ProtectedRoute>
              <CompanyReflexesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/roadmap"
          element={
            <ProtectedRoute>
              <BusinessEvolutionRoadmapPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/constitution"
          element={
            <ProtectedRoute>
              <BusinessConstitutionPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/market-intelligence"
          element={
            <ProtectedRoute>
              <MarketIntelligencePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/governance"
          element={
            <ProtectedRoute>
              <GovernanceCenterPage />
            </ProtectedRoute>
          }
        />
        <Route
  path="/dashboard/value-at-risk"
  element={
    <ProtectedRoute>
      <ValueAtRiskPage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/autopsy-studio"
  element={
    <ProtectedRoute>
      <AutopsyStudioPage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/revenue-autopsy"
  element={
    <ProtectedRoute>
      <RevenueAutopsyPage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/ltv-autopilot"
  element={
    <ProtectedRoute>
      <LtvAutopilotPage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/bottleneck-market"
  element={
    <ProtectedRoute>
      <BottleneckMarketMakerPage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/uncertainty-map"
  element={
    <ProtectedRoute>
      <UncertaintyMapPage />
    </ProtectedRoute>
  }
/>
   <Route
     path="/dashboard/unknowns"
     element={
       <ProtectedRoute>
         <UnknownsEnginePage />
       </ProtectedRoute>
     }
   />
        <Route
          path="/dashboard/voicemails"
          element={
            <ProtectedRoute>
              <VoicemailsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/leads"
          element={
            <ProtectedRoute>
              <LeadsPage />
            </ProtectedRoute>
          }
        />
        <Route path="/dashboard/pipeline" element={<ProtectedRoute><LeadPipelinePage /></ProtectedRoute>} />
        <Route
          path="/dashboard/leads/:id"
          element={
            <ProtectedRoute>
              <LeadDetailPage />
            </ProtectedRoute>
          }
        />
                <Route
          path="/dashboard/customers"
          element={
            <ProtectedRoute>
              <CustomersPage />
            </ProtectedRoute>
          }
        />
                <Route
          path="/dashboard/customers/:id"
          element={
            <ProtectedRoute>
              <CustomerDetailPage />
            </ProtectedRoute>
          }
        />
                <Route
          path="/dashboard/customers/:id/sites"
          element={
            <ProtectedRoute>
              <CustomerSitesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/customers/:customerId/sites/:siteId/twin"
          element={
            <ProtectedRoute>
              <PropertyDigitalTwinPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/customers/:customerId/sites/:siteId/intelligence"
          element={
            <ProtectedRoute>
              <PropertyIntelligencePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/homes/:siteId"
          element={
            <ProtectedRoute>
              <HomeLifetimeGraphPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/homes/:siteId/capital-plan"
          element={
            <ProtectedRoute>
              <HomeCapitalPlanPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/homes/:siteId/passport"
          element={
            <ProtectedRoute>
              <HomePassportNetworkPage />
            </ProtectedRoute>
          }
        />
                <Route
          path="/dashboard/customer-intelligence"
          element={
            <ProtectedRoute>
              <CustomerIntelligencePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/outbound-campaigns"
          element={
            <ProtectedRoute>
              <OutboundCampaignsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/referrals"
          element={
            <ProtectedRoute>
              <ReferralsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/loyalty"
          element={
            <ProtectedRoute>
              <LoyaltyPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/points-ledger"
          element={
            <ProtectedRoute>
              <PointsLedgerPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/voicemail-drops"
          element={
            <ProtectedRoute>
              <VoicemailDropsPage />
            </ProtectedRoute>
          }
        />
          <Route
            path="/dashboard/voice-brand"
            element={
              <ProtectedRoute>
                <VoiceBrandPage />
              </ProtectedRoute>
            }
          />
        <Route
          path="/dashboard/call-masking"
          element={
            <ProtectedRoute>
              <CallMaskingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/ai-agent-callers"
          element={
            <ProtectedRoute>
              <AgentCallersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/power-dialer"
          element={
            <ProtectedRoute>
              <PowerDialerPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/power-dialer/:campaignId"
          element={
            <ProtectedRoute>
              <PowerDialerPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/speed-to-lead"
          element={
            <ProtectedRoute>
              <SpeedToLeadPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/neighborhood-revenue"
          element={
            <ProtectedRoute>
              <NeighborhoodRevenuePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/marketing"
          element={
            <ProtectedRoute>
              <MarketingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/marketing/calendar"
          element={
            <ProtectedRoute>
              <ContentCalendarPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/marketing/creative"
          element={
            <ProtectedRoute>
              <MarketingCreativeStudioPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/lifecycle"
          element={
            <ProtectedRoute>
              <LifecycleTouchesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/email-campaigns"
          element={
            <ProtectedRoute>
              <EmailCampaignsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/audiences"
          element={
            <ProtectedRoute>
              <AudiencesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/campaigns/:id"
          element={
            <ProtectedRoute>
              <CampaignDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/jobs"
          element={
            <ProtectedRoute>
              <JobsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/jobs-closeout"
          element={
            <ProtectedRoute>
              <JobsCloseoutQueuePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/jobs/:id"
          element={
            <ProtectedRoute>
              <JobDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/calendar"
          element={
            <ProtectedRoute>
              <CalendarPage />
            </ProtectedRoute>
          }
        />
<Route path="/dashboard/marketing/canvassing" element={<ProtectedRoute><CanvassingPage /></ProtectedRoute>} />
<Route path="/marketing/canvassing" element={<Navigate to="/dashboard/marketing/canvassing" replace />} />
<Route path="/dashboard/voice-resilience" element={<ProtectedRoute><VoiceResiliencePage /></ProtectedRoute>} />
<Route path="/dashboard/phone-integrations" element={<ProtectedRoute><PhoneIntegrationsPage /></ProtectedRoute>} />
<Route
  path="/dashboard/direct-mail"
  element={
    <ProtectedRoute>
      <DirectMailPage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/work-order-guard"
  element={
    <ProtectedRoute>
      <WorkOrderGuardPage />
    </ProtectedRoute>
  }
/>
        <Route
          path="/dashboard/calendar-feeds"
          element={
            <ProtectedRoute>
              <CalendarFeedsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/business-profile"
          element={
            <ProtectedRoute>
              <BusinessProfilePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/insights"
          element={
            <ProtectedRoute>
              <InsightsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/quotes"
          element={
            <ProtectedRoute>
              <QuotesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/snapshots"
          element={
            <ProtectedRoute>
              <DashboardSnapshotsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/quotes/:id"
          element={
            <ProtectedRoute>
              <QuoteDetailPage />
            </ProtectedRoute>
          }
        />
        <Route path="/quote/:token" element={<QuoteAcceptPage />} />
        <Route path="/renew/:token" element={<RenewMembershipPage />} />
        <Route path="/sign/:token" element={<SignDocumentPage />} />
        <Route path="/inspection/:token" element={<InspectionReportPublicPage />} />
        <Route path="/summary/:token" element={<JobSummaryPublicPage />} />
        <Route path="/win/:token" element={<WinCardPublicPage />} />
        <Route path="/data-room" element={<ExitDataRoomPublicPage />} />
        <Route path="/findings/:token" element={<FindingsPackagePublicPage />} />
        <Route path="/invoice/:token" element={<InvoicePage />} />
        <Route path="/shared/dashboard/:token" element={<SharedDashboardPage />} />
        <Route path="/wallboard/:token" element={<WallboardPage />} />
        <Route path="/kiosk" element={<KioskPage />} />
        <Route path="/dashboard/kiosk" element={<ProtectedRoute><KioskSettingsPage /></ProtectedRoute>} />
        <Route path="/dashboard/data-protection" element={<ProtectedRoute><DlpSettingsPage /></ProtectedRoute>} />
        <Route path="/invite/:token" element={<InviteAcceptPage />} />
                <Route
          path="/dashboard/knowledge"
          element={
            <ProtectedRoute>
              <KnowledgeBasePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/trust-bank"
          element={
            <ProtectedRoute>
              <CustomerTrustBankPage />
            </ProtectedRoute>
          }
        />
                <Route
          path="/dashboard/recovery"
          element={
            <ProtectedRoute>
              <RevenueRecoveryLedgerPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/leak-report"
          element={
            <ProtectedRoute>
              <LeakReportPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/recovery/statements"
          element={
            <ProtectedRoute>
              <MoneyRecoveredStatementsPage />
            </ProtectedRoute>
          }
        />
        <Route path="/dashboard/results-plan" element={<ProtectedRoute><ResultsPlanPage /></ProtectedRoute>} />
        <Route path="/dashboard/invoice-outcomes" element={<ProtectedRoute><InvoiceOutcomesPage /></ProtectedRoute>} />
        <Route path="/dashboard/invoice-outcomes/:statementId" element={<ProtectedRoute><InvoiceOutcomesPage /></ProtectedRoute>} />
        <Route path="/dashboard/pilot-results" element={<ProtectedRoute><PilotResultsPage /></ProtectedRoute>} />
        <Route
          path="/dashboard/results"
          element={
            <ProtectedRoute>
              <ValueScoreboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/revenue-protection"
          element={
            <ProtectedRoute>
              <RevenueProtectionPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/workflows"
          element={
            <ProtectedRoute>
              <WorkflowsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/workflow-compiler"
          element={
            <ProtectedRoute>
              <WorkflowCompilerPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/benchmarks"
          element={
            <ProtectedRoute>
              <BenchmarksPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/org-knowledge"
          element={
            <ProtectedRoute>
              <OrgKnowledgePage />
            </ProtectedRoute>
          }
        />
                <Route
          path="/dashboard/playbooks"
          element={
            <ProtectedRoute>
              <PlaybooksPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/trade-playbooks"
          element={
            <ProtectedRoute>
              <TradePlaybooksPage />
            </ProtectedRoute>
          }
        />
<Route
  path="/dashboard/playbook-library"
  element={
    <ProtectedRoute>
      <PlaybookLibraryPage />
    </ProtectedRoute>
  }
/>
        <Route
          path="/dashboard/agent-governance"
          element={
            <ProtectedRoute>
              <AgentGovernancePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/agent-actions"
          element={
            <ProtectedRoute>
              <AgentActionsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/ai-control-room"
          element={
            <ProtectedRoute>
              <AiControlRoomRoute />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/emergency-network"
          element={
            <ProtectedRoute>
              <EmergencyNetworkPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/ai-reliability"
          element={
            <ProtectedRoute>
              <AiReliabilityPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/ai-transparency"
          element={
            <ProtectedRoute>
              <AiTransparencyPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/agent-company"
          element={
            <ProtectedRoute>
              <AgentCompanyPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/agent-network"
          element={
            <ProtectedRoute>
              <AgentNetworkPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/agent-commerce"
          element={
            <ProtectedRoute>
              <AgentCommercePage />
            </ProtectedRoute>
          }
        />
        <Route path="/oauth/authorize" element={<OAuthAuthorizePage />} />
        <Route
          path="/dashboard/evaluation-plane"
          element={
            <ProtectedRoute>
              <EvaluationPlanePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/agent-marketplace"
          element={
            <ProtectedRoute>
              <AgentMarketplacePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/outcome-clearinghouse/:recordId?"
          element={
            <ProtectedRoute>
              <OutcomeClearinghousePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/autonomy-budget"
          element={
            <ProtectedRoute>
              <AutonomyBudgetPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/execution-reliability"
          element={
            <ProtectedRoute>
              <ExecutionReliabilityPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/dispatch"
          element={
            <ProtectedRoute>
              <PlanFeatureGate feature="dispatchBoard">
                <DispatchBoardPage />
              </PlanFeatureGate>
            </ProtectedRoute>
          }
        />
  <Route
    path="/dashboard/assignment-rules"
    element={
      <ProtectedRoute>
        <DispatchRulesPage />
      </ProtectedRoute>
    }
  />
   <Route
     path="/dashboard/assignment-rules/fair-tiebreaking"
     element={
       <ProtectedRoute>
         <DispatchRandomizationPage />
       </ProtectedRoute>
     }
   />
        <Route
          path="/dashboard/routing"
          element={
            <ProtectedRoute>
              <AdvancedRoutingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/blocklist"
          element={
            <ProtectedRoute>
              <BlocklistPage />
            </ProtectedRoute>
          }
        />
              <Route
          path="/dashboard/call-routing"
          element={
            <ProtectedRoute>
              <CallRoutingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/calls/flows"
          element={
            <ProtectedRoute>
              <CallFlowsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/calls/flows/:id"
          element={
            <ProtectedRoute>
              <CallFlowsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/lead-assignment"
          element={
            <ProtectedRoute>
              <LeadAssignmentPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/lead-scoring"
          element={
            <ProtectedRoute>
              <LeadScoringPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/insurance-claims"
          element={
            <ProtectedRoute>
              <InsuranceClaimsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/risk-intelligence"
          element={
            <ProtectedRoute>
              <RiskIntelligencePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/compliance"
          element={
            <ProtectedRoute>
              <ComplianceCenterPage />
            </ProtectedRoute>
          }
        />
        <Route path="/dashboard/compliance-workspace" element={<ProtectedRoute><ComplianceWorkspacePage /></ProtectedRoute>} />
        <Route path="/dashboard/refrigerant-leaks" element={<ProtectedRoute><LeakCasesPage /></ProtectedRoute>} />
        <Route
          path="/dashboard/documents"
          element={
            <ProtectedRoute>
              <DocumentsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/gallery"
          element={
            <ProtectedRoute>
              <GalleryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/permit-intelligence"
          element={
            <ProtectedRoute>
              <PermitIntelligencePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/permits"
          element={
            <ProtectedRoute>
              <PermitCenterPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/callback-root-cause"
          element={
            <ProtectedRoute>
              <CallbackRootCausePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/reports"
          element={
            <ProtectedRoute>
              <ReportsLibraryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/data-platform"
          element={
            <ProtectedRoute>
              <DataPlatformPage />
            </ProtectedRoute>
          }
        />
<Route
  path="/dashboard/business-kpis"
  element={
    <ProtectedRoute>
      <BusinessKpisPage />
    </ProtectedRoute>
  }
/>
   <Route
     path="/dashboard/bi-connectors"
     element={
       <ProtectedRoute>
         <BiConnectorsPage />
       </ProtectedRoute>
     }
   />
        <Route
          path="/dashboard/reports/scheduled"
          element={
            <ProtectedRoute>
              <ScheduledReportsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/job-autopsy"
          element={
            <ProtectedRoute>
              <JobAutopsyPage />
            </ProtectedRoute>
          }
        />
        <Route
  path="/dashboard/autonomy-readiness"
  element={
    <ProtectedRoute>
      <AutonomyReadinessPage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/accounting/overview"
  element={
    <ProtectedRoute>
      <AccountingPage />
    </ProtectedRoute>
  }
/>
        <Route
          path="/dashboard/navigation"
          element={
            <ProtectedRoute>
              <NavigationCenterPage />
            </ProtectedRoute>
          }
        />
<Route
  path="/dashboard/budgets"
  element={
    <ProtectedRoute>
      <BudgetsPage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/location-privacy"
  element={
    <ProtectedRoute>
      <LocationPrivacyPage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/site-safety"
  element={
    <ProtectedRoute>
      <SiteSafetyPage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/safety-report"
  element={
    <ProtectedRoute>
      <SafetyReportPage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/per-diem"
  element={
    <ProtectedRoute>
      <PerDiemPage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/talent"
  element={
    <ProtectedRoute>
      <TalentNetworkPage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/prevailing-wage"
  element={
    <ProtectedRoute>
      <PrevailingWagePage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/chart-of-accounts"
  element={
    <ProtectedRoute>
      <ChartOfAccountsPage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/multi-entity-reporting"
  element={
    <ProtectedRoute>
      <MultiEntityReportingPage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/fixed-assets"
  element={
    <ProtectedRoute>
      <FixedAssetsPage />
    </ProtectedRoute>
  }
/>
<Route
  path="/accounting/fixed-assets"
  element={
    <ProtectedRoute>
      <FixedAssetsPage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/payroll"
  element={
    <ProtectedRoute>
      <PayrollPage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/expenses"
  element={
    <ProtectedRoute>
      <ExpensesPage />
    </ProtectedRoute>
  }
/>
<Route path="/dashboard/money-scorecard" element={<ProtectedRoute><MoneyScorecardPage /></ProtectedRoute>} />
<Route
  path="/dashboard/commissions"
  element={
    <ProtectedRoute>
      <CommissionsPage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/payroll-sync"
  element={
    <ProtectedRoute>
      <PayrollSyncPage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/payroll-connectors"
  element={
    <ProtectedRoute>
      <PayrollConnectorsPage />
    </ProtectedRoute>
  }
/>
        <Route
          path="/dashboard/job-quality-gate"
          element={
            <ProtectedRoute>
              <JobQualityGateSettingsPage />
            </ProtectedRoute>
          }
        />
        <Route path="/dashboard/settings/statuses" element={<ProtectedRoute><StatusSettingsPage /></ProtectedRoute>} />
        <Route path="/dashboard/settings/center" element={<Navigate to="/dashboard/settings" replace />} />
        <Route
          path="/dashboard/settings/chat-widget"
          element={
            <ProtectedRoute>
              <ChatWidgetSettingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/settings/widget-studio"
          element={
            <ProtectedRoute>
              <WidgetStudioPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/settings/website-widgets"
          element={
            <ProtectedRoute>
              <WebsiteWidgetsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/settings/call-tracking"
          element={
            <ProtectedRoute>
              <DynamicNumbersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/settings/trust-badge"
          element={
            <ProtectedRoute>
              <TrustBadgeSettingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/evidence-chain"
          element={
            <ProtectedRoute>
              <EvidenceChainPage />
            </ProtectedRoute>
          }
        />
  <Route
    path="/dashboard/service-twin"
    element={
      <ProtectedRoute>
        <ServiceTwinPage />
      </ProtectedRoute>
    }
  />
        <Route
          path="/dashboard/install-closeout"
          element={
            <ProtectedRoute>
              <InstallCloseoutPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/warranty-claims"
          element={
            <ProtectedRoute>
              <WarrantyClaimRecoveryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/supplier-audit"
          element={
            <ProtectedRoute>
              <SupplierAuditPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/protection-plans"
          element={
            <ProtectedRoute>
              <ProtectionPlansPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/labor-marketplace"
          element={
            <ProtectedRoute>
              <LaborMarketplacePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/contracts"
          element={
            <ProtectedRoute>
              <CommercialContractsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/work-orders"
          element={
            <ProtectedRoute>
              <WorkOrdersPage />
            </ProtectedRoute>
          }
        />
<Route
  path="/dashboard/agreements"
  element={
    <ProtectedRoute>
      <ServiceAgreementsPage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/agreements/:id"
  element={
    <ProtectedRoute>
      <ServiceAgreementDetailPage />
    </ProtectedRoute>
  }
/>
        <Route
          path="/dashboard/contract-intelligence"
          element={
            <ProtectedRoute>
              <ContractIntelligencePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/reviews"
          element={
            <ProtectedRoute>
              <ReviewsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/memberships"
          element={
            <ProtectedRoute>
              <MembershipsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/memberships/renewals"
          element={
            <ProtectedRoute>
              <MembershipRenewalsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/memberships/renewals/campaign"
          element={
            <ProtectedRoute>
              <RenewalCampaignPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/gift-cards"
          element={
            <ProtectedRoute>
              <GiftCardsPage />
            </ProtectedRoute>
          }
        />
         <Route
     path="/dashboard/wallet-passes"
     element={
       <ProtectedRoute>
         <WalletPassesPage />
       </ProtectedRoute>
     }
   />
        <Route
          path="/dashboard/recurring-jobs"
          element={
            <ProtectedRoute>
              <RecurringJobsPage />
            </ProtectedRoute>
          }
        />
<Route
  path="/dashboard/trade-packs"
  element={
    <ProtectedRoute>
      <TradePacksPage />
    </ProtectedRoute>
  }
/>
   <Route
     path="/dashboard/landscaping"
     element={
       <ProtectedRoute>
         <LandscapingPage />
       </ProtectedRoute>
     }
   />
<Route path="/dashboard/trade-compliance" element={<ProtectedRoute><TradeCompliancePage /></ProtectedRoute>} />
<Route
  path="/dashboard/pest-ops"
  element={
    <ProtectedRoute>
      <PestOpsPage />
    </ProtectedRoute>
  }
/>
        <Route
          path="/dashboard/commercial"
          element={
            <ProtectedRoute>
              <CommercialPackPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/packs"
          element={
            <ProtectedRoute>
              <PacksPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/portal-submissions"
          element={
            <ProtectedRoute>
              <PortalSubmissionsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tech/field"
          element={
            <TechnicianRoute>
              <TechnicianFieldPage />
            </TechnicianRoute>
          }
        />
        <Route
          path="/tech/today"
          element={
            <TechnicianRoute>
              <TechnicianTodayPage />
            </TechnicianRoute>
          }
        />
        <Route
          path="/tech/job-board"
          element={
            <TechnicianRoute>
              <TechnicianJobBoardPage />
            </TechnicianRoute>
          }
        />
        <Route
          path="/tech/dvir"
          element={
            <TechnicianRoute>
              <TechnicianDvirPage />
            </TechnicianRoute>
          }
        />
        <Route
          path="/tech/profile"
          element={
            <TechnicianRoute>
              <TechnicianProfilePage />
            </TechnicianRoute>
          }
        />
<Route
  path="/tech/safety"
  element={
    <TechnicianRoute>
      <TechnicianSafetyPage />
    </TechnicianRoute>
  }
/>
<Route
  path="/tech/safety/meetings"
  element={
    <TechnicianRoute>
      <TechnicianMeetingsPage />
    </TechnicianRoute>
  }
/>
<Route
  path="/tech/job/:jobId/jha"
  element={
    <TechnicianRoute>
      <TechnicianJhaPage />
    </TechnicianRoute>
  }
/>
        <Route
          path="/tech/job/:jobId"
          element={
            <TechnicianRoute>
              <TechnicianJobBriefPage />
            </TechnicianRoute>
          }
        />
        <Route
          path="/tech/messages"
          element={
            <TechnicianRoute>
              <TechnicianMessagesPage />
            </TechnicianRoute>
          }
        />
        <Route
          path="/tech/messages/:jobId"
          element={
            <TechnicianRoute>
              <TechnicianJobThreadPage />
            </TechnicianRoute>
          }
        />
        <Route
          path="/dashboard/field-messages"
          element={
            <ProtectedRoute>
              <FieldMessagesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tech/schedule"
          element={
            <TechnicianRoute>
              <TechnicianSchedulePage />
            </TechnicianRoute>
          }
        />
        <Route
          path="/tech/truck-stock"
          element={
            <TechnicianRoute>
              <TruckStockPage />
            </TechnicianRoute>
          }
        />
        <Route
          path="/tech/truck-transfers"
          element={
            <TechnicianRoute>
              <TechTruckTransfersPage />
            </TechnicianRoute>
          }
        />
        <Route
          path="/tech/earnings"
          element={
            <TechnicianRoute>
              <TechEarningsPage />
            </TechnicianRoute>
          }
        />
        <Route
          path="/tech/deposits"
          element={
            <TechnicianRoute>
              <TechnicianDepositsPage />
            </TechnicianRoute>
          }
        />
<Route path="/tech/pay" element={<TechnicianRoute><Suspense fallback={<PageLoader />}><TechnicianPayPage /></Suspense></TechnicianRoute>} />
<Route path="/tech/timesheet" element={<TechnicianRoute><Suspense fallback={<PageLoader />}><TechnicianTimesheetPage /></Suspense></TechnicianRoute>} />
        <Route
          path="/dashboard/expert-assist"
          element={
            <TechnicianRoute>
              <ExpertAssistInboxPage />
            </TechnicianRoute>
          }
        />
<Route path="/dashboard/pay" element={<ProtectedRoute><Suspense fallback={<PageLoader />}><PayCapitalPage /></Suspense></ProtectedRoute>} />
<Route path="/staff/pay-controls" element={<StaffRoute><Suspense fallback={<PageLoader />}><PayControlsAdminPage /></Suspense></StaffRoute>} />
<Route path="/staff/payment-protection" element={<StaffRoute><Suspense fallback={<PageLoader />}><PaymentProtectionAdminPage /></Suspense></StaffRoute>} />       
        <Route
          path="/dashboard/expert-assist/:requestId"
          element={
            <TechnicianRoute>
              <ExpertAssistThreadPage />
            </TechnicianRoute>
          }
        />
        <Route
          path="/dashboard/on-call"
          element={
            <ProtectedRoute>
              <OnCallPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/notification-routing"
          element={
            <ProtectedRoute>
              <NotificationRoutingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/mobile-alerts"
          element={
            <ProtectedRoute>
              <MobileSurfacesSettingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/mutual-aid"
          element={
            <ProtectedRoute>
              <MutualAidPage />
            </ProtectedRoute>
          }
        />
                <Route
          path="/dashboard/network"
          element={
            <ProtectedRoute>
              <NetworkHubPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/network/peer"
          element={
            <ProtectedRoute>
              <PeerNetworkPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/network/handoffs"
          element={
            <ProtectedRoute>
              <NetworkHandoffsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/network/capacity-exchange"
          element={
            <ProtectedRoute>
              <CapacityExchangePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/job-board"
          element={
            <ProtectedRoute>
              <JobBoardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/customer-experience"
          element={
            <ProtectedRoute>
              <CustomerExperiencePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/surveys"
          element={
            <ProtectedRoute>
              <SurveysPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/demand-exchange"
          element={
            <ProtectedRoute>
              <HomeDemandExchangePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/network/skill-market"
          element={
            <ProtectedRoute>
              <SkillMarketPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/settings/labs"
          element={
            <ProtectedRoute>
              <LabsConsolePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/context-engine"
          element={
            <ProtectedRoute>
              <ContextEnginePage />
            </ProtectedRoute>
          }
        />
        <Route path="/dashboard/sales" element={<ProtectedRoute><SalesHubPage /></ProtectedRoute>} />
        <Route
          path="/dashboard/price-book"
          element={
            <ProtectedRoute>
              <PriceBookPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/takeoff"
          element={
            <ProtectedRoute>
              <TakeoffPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/takeoff/:id"
          element={
            <ProtectedRoute>
              <TakeoffDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/price-lists"
          element={
            <ProtectedRoute>
              <PriceListsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/form-builder"
          element={
            <ProtectedRoute>
              <FormBuilderPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/job-templates"
          element={
            <ProtectedRoute>
              <JobTemplatesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/sop-library"
          element={
            <ProtectedRoute>
              <SopLibraryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/safety/sds"
          element={
            <ProtectedRoute>
              <SdsLibraryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/valuation"
          element={
            <ProtectedRoute>
              <ValuationPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/training"
          element={
            <ProtectedRoute>
              <SopTrainingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/service-catalog"
          element={
            <ProtectedRoute>
              <ServiceCatalogPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/vendors"
          element={
            <ProtectedRoute>
              <VendorManagementPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/supplier-catalog"
          element={
            <ProtectedRoute>
              <SupplierCatalogPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/parts-sourcing"
          element={
            <ProtectedRoute>
              <PartsSourcingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/supplier-punchout"
          element={
            <ProtectedRoute>
              <SupplierPunchoutPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/inventory"
          element={
            <ProtectedRoute>
              <InventoryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/inventory/counts"
          element={
            <ProtectedRoute>
              <InventoryCountsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/inventory/rma"
          element={
            <ProtectedRoute>
              <VendorRmaPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/tools"
          element={
            <ProtectedRoute>
              <ToolCribPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/break-compliance"
          element={
            <ProtectedRoute>
              <BreakCompliancePage />
            </ProtectedRoute>
          }
        />
<Route
  path="/dashboard/labor-signals"
  element={
    <ProtectedRoute>
      <LaborSignalsPage />
    </ProtectedRoute>
  }
/>
        <Route
          path="/dashboard/inventory/trucks"
          element={
            <ProtectedRoute>
              <TruckOperationsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/help"
          element={
            <ProtectedRoute>
              <HelpPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/underpriced-jobs"
          element={
            <ProtectedRoute>
              <UnderpricedJobsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/help/hub"
          element={
            <ProtectedRoute>
              <SupportHubPage />
            </ProtectedRoute>
          }
        />
        <Route path="/dashboard/asset-hub" element={<ProtectedRoute><AssetHubPage /></ProtectedRoute>} />
        <Route path="/dashboard/equipment" element={<Navigate to="/dashboard/equipment-health" replace />} />
        <Route
          path="/dashboard/equipment-health"
          element={
            <ProtectedRoute>
              <EquipmentLifecyclePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/building-telemetry"
          element={
            <ProtectedRoute>
              <BuildingTelemetryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/equipment-passports"
          element={
            <ProtectedRoute>
              <EquipmentPassportsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/equipment-passports/:code"
          element={
            <ProtectedRoute>
              <EquipmentPassportDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/tags"
          element={
            <ProtectedRoute>
              <TagsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/home-passports"
          element={
            <ProtectedRoute>
              <HomePassportsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/home-passports/:code"
          element={
            <ProtectedRoute>
              <HomePassportDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/oem-intelligence"
          element={
            <ProtectedRoute>
              <OEMIntelligencePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/oem-graph"
          element={
            <ProtectedRoute>
              <OemGraphPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/recalls"
          element={
            <ProtectedRoute>
              <RecallCenterPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/time-off"
          element={
            <ProtectedRoute>
              <TimeOffPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/templates"
          element={
            <ProtectedRoute>
              <TemplatesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/document-templates"
          element={
            <ProtectedRoute>
              <DocumentTemplatesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/geo-grid"
          element={
            <ProtectedRoute>
              <GeoGridPage />
            </ProtectedRoute>
          }
        />
        <Route path="/dashboard/workforce" element={<ProtectedRoute><WorkforcePage /></ProtectedRoute>} />
        <Route
          path="/dashboard/hr"
          element={
            <ProtectedRoute>
              <HrOnboardingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/identity-graph"
          element={
            <ProtectedRoute>
              <UniversalIdentityPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/field-intelligence"
          element={
            <ProtectedRoute>
              <FieldIntelligencePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/home-record"
          element={
            <ProtectedRoute>
              <HomeRecordPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/home-health"
          element={
            <ProtectedRoute>
              <HomeHealthPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/home-passport"
          element={
            <ProtectedRoute>
              <HomeServicePassportPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/home-passport/pilot"
          element={
            <ProtectedRoute>
              <HomePassportPilotPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/property-intelligence"
          element={
            <ProtectedRoute>
              <PropertyIntelligencePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/fleet-economics"
          element={
            <ProtectedRoute>
              <FleetEconomicsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/telematics"
          element={
            <ProtectedRoute>
              <TelematicsOSPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/team/:id"
          element={
            <ProtectedRoute>
              <TechnicianDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/fleet-intelligence"
          element={
            <ProtectedRoute>
              <FleetIntelligencePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/vehicles"
          element={
            <ProtectedRoute>
              <VehiclesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/fleet-dvir"
          element={
            <ProtectedRoute>
              <FleetDvirPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/fuel-cards"
          element={
            <ProtectedRoute>
              <FuelCardsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/card-feed"
          element={
            <ProtectedRoute>
              <CardFeedPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/live-map"
          element={
            <ProtectedRoute>
              <LiveMapPage />
            </ProtectedRoute>
          }
        />
        <Route
  path="/dashboard/wallboard"
  element={
    <ProtectedRoute>
      <WallboardSettingsPage />
    </ProtectedRoute>
  }
/>
        <Route path="/dashboard/today" element={<ProtectedRoute><TodayPage /></ProtectedRoute>} />
        <Route path="/dashboard/today/tv" element={<ProtectedRoute><TodayWallboardPage /></ProtectedRoute>} />
        <Route
          path="/dashboard/next-best-actions"
          element={
            <ProtectedRoute>
              <NextBestActionsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/call-queue"
          element={
            <ProtectedRoute>
              <CallQueuePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/rescue-loop"
          element={
            <ProtectedRoute>
              <RescueLoopPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/diagnosis-copilot"
          element={
            <ProtectedRoute>
              <DiagnosisCopilotPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/remote-resolution"
          element={
            <ProtectedRoute>
              <RemoteResolutionPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/failure-genome"
          element={
            <ProtectedRoute>
              <FailureGenomePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/live-copilot"
          element={
            <TechnicianRoute>
              <LiveCopilotPage />
            </TechnicianRoute>
          }
        />
        <Route
          path="/dashboard/margin-guardrails"
          element={
            <ProtectedRoute>
              <MarginGuardrailsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/promo-codes"
          element={
            <ProtectedRoute>
              <PromoCodesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/quote-truth"
          element={
            <ProtectedRoute>
              <QuoteTruthEnginePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/operational-truth"
          element={
            <ProtectedRoute>
              <OperationalTruthPage />
            </ProtectedRoute>
          }
        />
            <Route
          path="/dashboard/incentives"
          element={
            <ProtectedRoute>
              <IncentiveEnginePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/projects"
          element={
            <ProtectedRoute>
              <InstallProjectsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/projects/:projectId"
          element={
            <ProtectedRoute>
              <InstallProjectsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/change-orders"
          element={
            <ProtectedRoute>
              <ChangeOrdersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/change-orders/:changeOrderId"
          element={
            <ProtectedRoute>
              <ChangeOrdersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/rebate-intelligence"
          element={
            <ProtectedRoute>
              <RebateIntelligencePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/closeout"
          element={
            <ProtectedRoute>
              <CloseoutBoardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/repair-replace"
          element={
            <ProtectedRoute>
              <RepairReplaceAdvisorPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/energy-intelligence"
          element={
            <ProtectedRoute>
              <EnergyIntelligencePage />
            </ProtectedRoute>
          }
        />
                <Route
          path="/dashboard/automation-marketplace"
          element={
            <ProtectedRoute>
              <AutomationMarketplacePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/franchise"
          element={
            <ProtectedRoute>
              <FranchiseCommandCenterPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/event-bus"
          element={
            <ProtectedRoute>
              <EventBusPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/event-prediction-mesh"
          element={
            <ProtectedRoute>
              <EventPredictionMeshPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/franchise/governance"
          element={
            <ProtectedRoute>
              <FranchiseGovernancePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/activity-ledger"
          element={
            <ProtectedRoute>
              <ActivityLedgerPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/workflow-health"
          element={
            <ProtectedRoute>
              <WorkflowHealthPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/trash"
          element={
            <ProtectedRoute>
              <TrashPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/duplicates"
          element={
            <ProtectedRoute>
              <DuplicatesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/compliance-rules"
          element={
            <ProtectedRoute>
              <ComplianceRulesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/fair-sale"
          element={
            <ProtectedRoute>
              <FairSalePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/technician-capacity"
          element={
            <ProtectedRoute>
              <TechnicianCapacityPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/consumer-protection"
          element={
            <ProtectedRoute>
              <ConsumerProtectionPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/right-to-cancel"
          element={
            <ProtectedRoute>
              <RescissionPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/service-areas"
          element={
            <ProtectedRoute>
              <ServiceAreasPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/apprenticeship"
          element={
            <ProtectedRoute>
              <TechnicianApprenticeshipPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/adoption"
          element={
            <ProtectedRoute>
              <AdoptionOSPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/ai-call-qa"
          element={
            <ProtectedRoute>
              <AiCallQaPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/staff-call-qa"
          element={
            <ProtectedRoute>
              <StaffCallQaPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/outcome-benchmarks"
          element={
            <ProtectedRoute>
              <OutcomeBenchmarkNetworkPage />
            </ProtectedRoute>
          }
        />
<Route
  path="/dashboard/settings/insights"
  element={
    <ProtectedRoute>
      <InsightsSettingsPage />
    </ProtectedRoute>
  }
/>
        <Route
          path="/dashboard/first-time-fix"
          element={
            <ProtectedRoute>
              <FirstTimeFixAutopilotPage />
            </ProtectedRoute>
          }
        />
          <Route
            path="/dashboard/service-intelligence-loop"
            element={
              <ProtectedRoute>
                <ServiceIntelligenceLoopPage />
              </ProtectedRoute>
            }
          />
<Route
  path="/dashboard/duration-intelligence"
  element={
    <ProtectedRoute>
      <DurationIntelligencePage />
    </ProtectedRoute>
  }
/>
<Route
  path="/dashboard/resolution-probability"
  element={
    <ProtectedRoute>
      <ResolutionProbabilityPage />
    </ProtectedRoute>
  }
/>
        <Route
          path="/dashboard/experiments"
          element={
            <ProtectedRoute>
              <OpsExperimentsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/capacity-demand"
          element={
            <ProtectedRoute>
              <CapacityDemandPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/capacity-guard"
          element={
            <ProtectedRoute>
              <CapacityGuardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/cash-conversion"
          element={
            <ProtectedRoute>
              <CashConversionPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/staffing-forecast"
          element={
            <ProtectedRoute>
              <StaffingForecastPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/planning-board"
          element={
            <ProtectedRoute>
              <PlanningBoardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/seasonal-stabilizer"
          element={
            <ProtectedRoute>
              <SeasonalRevenueStabilizerPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/workforce-equilibrium"
          element={
            <ProtectedRoute>
              <WorkforceEquilibriumPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/business-drift"
          element={
            <ProtectedRoute>
              <BusinessDriftPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/reports/executive"
          element={
            <ProtectedRoute>
              <ExecutiveReportsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/opportunity-cost"
          element={
            <ProtectedRoute>
              <OpportunityCostLedgerPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/causal-shock-simulator"
          element={
            <ProtectedRoute>
              <CausalShockSimulatorPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/technician-performance"
          element={
            <ProtectedRoute>
              <TechnicianPerformancePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/lead-marketplaces"
          element={
            <ProtectedRoute>
              <LeadMarketplacesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/third-party-intake"
          element={
            <ProtectedRoute>
              <ThirdPartyIntakePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/click-to-cash"
          element={
            <ProtectedRoute>
              <ClickToCashAttributionPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/demand-os"
          element={
            <ProtectedRoute>
              <DemandOsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/skill-graph"
          element={
            <ProtectedRoute>
              <TechnicianSkillGraphPage />
            </ProtectedRoute>
          }
        />
        <Route path="/dashboard/trust-hub" element={<ProtectedRoute><TrustHubPage /></ProtectedRoute>} />
        <Route
          path="/dashboard/trust-passport"
          element={
            <ProtectedRoute>
              <TechnicianTrustPassportPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/technician-identity"
          element={
            <ProtectedRoute>
              <TechnicianIdentityGraphPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/reputation-credentials"
          element={
            <ProtectedRoute>
              <ReputationCredentialsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/territories"
          element={
            <ProtectedRoute>
              <TerritoriesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/technician-simulator"
          element={
            <ProtectedRoute>
              <TechnicianSimulatorPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/emergency-ops"
          element={
            <ProtectedRoute>
              <EmergencyOperationsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/weather-surge"
          element={
            <ProtectedRoute>
              <WeatherSurgeIntelligencePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/profitability"
          element={
            <ProtectedRoute>
              <ProfitabilityPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/economic-autopilot"
          element={
            <ProtectedRoute>
              <EconomicAutopilotPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/team"
          element={
            <ProtectedRoute>
              <TeamPage />
            </ProtectedRoute>
          }
        />
        <Route path="/dashboard/team/access" element={<ProtectedRoute><TeamAccessPage /></ProtectedRoute>} />
        <Route
          path="/dashboard/team/org-chart"
          element={
            <ProtectedRoute>
              <OrgChartPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/billing"
          element={
            <ProtectedRoute>
              <BillingPage />
            </ProtectedRoute>
          }
        />
<Route path="/dashboard/plan-limits" element={<ProtectedRoute><PlanLimitsPage /></ProtectedRoute>} />
        <Route
          path="/dashboard/billing/plans"
          element={
            <ProtectedRoute>
              <BillingPlansPage />
            </ProtectedRoute>
          }
        />
                <Route
          path="/dashboard/billing/update-payment"
          element={
            <ProtectedRoute>
              <UpdatePaymentMethodPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/settings/slack-teams"
          element={
            <ProtectedRoute>
              <SlackTeamsSettingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/billing/invoices"
          element={
            <ProtectedRoute>
              <BillingInvoicesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/billing/cancel"
          element={
            <ProtectedRoute>
              <CancelSubscriptionPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/billing/offboarding"
          element={
            <ProtectedRoute>
              <OffboardingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/integrations"
          element={
            <ProtectedRoute>
              <IntegrationsPage />
            </ProtectedRoute>
          }
        />
                <Route
          path="/dashboard/payments"
          element={
            <ProtectedRoute>
              <PaymentsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/payment-plans"
          element={
            <ProtectedRoute>
              <PaymentPlansPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/refunds"
          element={
            <ProtectedRoute>
              <RefundsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/financing"
          element={
            <ProtectedRoute>
              <FinancingCenterPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/financing/partners"
          element={
            <ProtectedRoute>
              <FinancingPartnersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/webhook-logs"
          element={
            <ProtectedRoute>
              <WebhookLogsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/whats-new"
          element={
            <ProtectedRoute>
              <WhatsNewPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard/desk"
          element={
            <ProtectedRoute>
              <DeskPage />
            </ProtectedRoute>
          }
        />
        <Route path="/dashboard/field-evidence" element={<ProtectedRoute><FieldEvidencePage /></ProtectedRoute>} />
        <Route path="/dashboard/interpreter" element={<ProtectedRoute><InterpreterSettingsPage /></ProtectedRoute>} />
        <Route path="/dashboard/pay-by-bank" element={<ProtectedRoute><PayByBankPage /></ProtectedRoute>} />
        <Route path="/dashboard/phone-payments" element={<ProtectedRoute><PhonePaymentsPage /></ProtectedRoute>} />
        <Route path="/dashboard/site-sketches" element={<ProtectedRoute><SiteSketchesPage /></ProtectedRoute>} />
        <Route path="/dashboard/site-sketches/:id" element={<ProtectedRoute><SiteSketchEditorPage /></ProtectedRoute>} />
        <Route path="/dashboard/weekly-scorecard" element={<ProtectedRoute><WeeklyScorecardPage /></ProtectedRoute>} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
    </DashboardShellSwitch>
    </HostGate>
  );
}

function App() {
  return (
    <>
      {/* WCAG 4.1.3: the one global live region that announce() (toasts, loading buttons, dashboard grid) writes into. */}
      <AriaLiveRegion />
      <PortalHostGate>
      <PayHostGate>
      <CustomDomainGate>
        <PdfBrandSync />
        <SupportHostGate>
        <TrustHostGate>
        <IntegrationsHostGate>
        <AcademyHostGate>
           <MarketplaceHostGate>
           <CareersHostGate>
          <PartnersHostGate>
            <SandboxHostGate><SitesHostGate><CommunityHostGate><AppRoutes /></CommunityHostGate></SitesHostGate></SandboxHostGate>
          </PartnersHostGate>
           </CareersHostGate>
           </MarketplaceHostGate>
        </AcademyHostGate>
        </IntegrationsHostGate>
        </TrustHostGate>
        </SupportHostGate>
        <UpdatePrompt />
        <NetworkStatusStrip />
      </CustomDomainGate>
      </PayHostGate>
      </PortalHostGate>
    </>
  );
}
export default App;
