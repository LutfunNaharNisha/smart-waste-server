# ♻️ EcoCycle — Smart Waste Collection & Recycling API

A modular, RESTful backend API powering EcoCycle, a Smart Waste Collection & Recycling Platform. Built with Node.js, Express.js, TypeScript, MongoDB, and Mongoose, the backend handles authentication, role-based authorization, waste collection workflows, payment processing, recycling management, notifications, and AI-powered assistance.

## 🌐 Live Application

**Backend API:** [https://smart-waste-server-beta.vercel.app/](https://smart-waste-server-beta.vercel.app/)

**Frontend Application:** [https://smart-waste-client-gray.vercel.app/](https://smart-waste-client-gray.vercel.app/)

**Backend Repository:** [GitHub](https://github.com/LutfunNaharNisha/smart-waste-server)

**Frontend Repository:** [GitHub](https://github.com/LutfunNaharNisha/smart-waste-client)

---

## 🔐 Admin Test Credentials

Use the following credentials to access the EcoCycle Admin Dashboard:

| Field        | Credentials          |
| ------------ | -------------------- |
| **Name**     | Lutfun Nahar Nisha   |
| **Email**    | `admin@ecocycle.com` |
| **Password** | `Admin123!`          |

## **Note:** These credentials are provided for testing and evaluation purposes only.

## 📖 Overview

EcoCycle provides a centralized backend system for managing waste collection and recycling operations.

The backend supports three user roles:

- **Admin:** Manages users, operators, waste categories, collection areas, collection requests, payments, and platform analytics.
- **Operator:** Manages assigned collection requests, pickup schedules, actual waste quantities, and recycling records.
- **Customer:** Creates waste collection requests, tracks collection progress, makes payments, and views transaction and recycling history.

The application follows a modular architecture to separate business logic, database operations, authentication, and API responsibilities.

---

## ✨ Key Features

### 🔐 Authentication & Authorization

- Better Auth integration.
- Email and password authentication.
- Google OAuth authentication.
- Secure session management.
- JWT-based authentication for API communication.
- Role-based access control (RBAC).
- Protected API endpoints.
- Resource ownership verification.
- Secure initial Admin setup.
- Admin-controlled Operator account creation.

### 👥 User Management

- Customer registration and authentication.
- Operator account management.
- Admin account management.
- User profile management.
- Account activation and deactivation.
- Role-based permissions.

### ♻️ Waste Category Management

- Create, read, update, and delete waste categories.
- Manage category descriptions and images.
- Configure collection prices per kilogram.
- Activate or deactivate categories.
- Preserve historical category information in existing collection records.

### 📍 Collection Area Management

- Create and manage collection areas.
- Configure city and district information.
- Activate or deactivate service areas.
- Validate service availability when customers submit requests.

### 📦 Collection Request Management

- Generate unique collection request numbers.
- Support multiple waste categories per request.
- Store estimated and actual waste quantities.
- Manage pickup addresses and schedules.
- Approve and reject requests.
- Assign and reassign operators.
- Enforce request status transitions.
- Track collection progress.

### 🚚 Waste Collection Management

- Manage operator assignments.
- Confirm pickup schedules.
- Record actual collected waste quantities.
- Upload collection proof images.
- Calculate final collection fees on the backend.
- Maintain collection history.

### 💳 Payment Processing

- Stripe payment gateway integration.
- Server-side payment session creation.
- Payment verification.
- Transaction record management.
- Payment status tracking.
- Duplicate transaction prevention.
- Failed and cancelled payment handling.
- Secure payment retry support.

### ♻️ Recycling Management

- Record recyclable and non-recyclable waste quantities.
- Associate recycling records with collection requests.
- Manage recycling centers where applicable.
- Validate recycling quantities.
- Track processing statuses.
- Provide recycling summaries to customers and administrators.

### 🤖 AI Integration

- Google Gemini API integration.
- AI-powered Waste Management Assistant.
- Explain waste categories and recycling methods.
- Suggest suitable categories based on waste descriptions.
- Provide waste reduction recommendations.
- Guide users through collection procedures.
- Dedicated backend AI endpoint.
- Secure API key management through environment variables.

### 🔔 Notification Management

- Store notifications in MongoDB.
- Associate notifications with individual users.
- Notify users about collection request updates.
- Notify operators about assignments.
- Notify customers about payment and recycling updates.

### 📊 Analytics & Reporting

- MongoDB aggregation pipelines.
- Monthly collection statistics.
- Monthly revenue reports.
- Waste category distribution.
- Recyclable vs. non-recyclable waste statistics.
- Area-wise collection analytics.
- Collection request status distribution.
- Operator collection statistics.

### ⚡ Additional Features

- Request search and filtering.
- Sorting and pagination.
- Input validation.
- Centralized error handling.
- ImageBB image hosting integration.
- Secure CORS configuration.
- Request and payment validation.

---

## 🛠️ Technology Stack

| Category             | Technologies                    |
| -------------------- | ------------------------------- |
| Runtime              | Node.js                         |
| Framework            | Express.js                      |
| Language             | TypeScript                      |
| Database             | MongoDB                         |
| ODM                  | Mongoose                        |
| Authentication       | Better Auth                     |
| Authorization        | JWT & Role-Based Access Control |
| Validation           | Zod                             |
| Payment Gateway      | Stripe                          |
| AI Integration       | Google Gemini API               |
| Image Hosting        | ImageBB                         |
| Database Analytics   | MongoDB Aggregation Pipeline    |
| Frontend Integration | REST API                        |
| Deployment           | Vercel                          |

---

## 🏗️ Architecture

EcoCycle follows a modular backend architecture that separates application responsibilities into dedicated modules.

### High-Level Architecture

```mermaid
flowchart TD
    A[Next.js Frontend] --> B[Express.js REST API]
    B --> C[Authentication & JWT Middleware]
    C --> D[Role-Based Authorization]
    D --> E[Controllers]
    E --> F[Services / Business Logic]
    F --> G[Mongoose Models]
    G --> H[(MongoDB)]

    F --> I[Stripe]
    F --> J[Google Gemini API]
    F --> K[ImageBB]
```

### Application Responsibilities

- **Routes:** Define API endpoints and middleware.
- **Controllers:** Handle HTTP requests and responses.
- **Services:** Implement business logic and workflows.
- **Models:** Define MongoDB document structures.
- **Middlewares:** Handle authentication, authorization, validation, and error processing.
- **Utilities:** Provide reusable helper functions and shared functionality.

---

## 🔐 Authentication Flow

Better Auth handles authentication, while the Express backend protects private resources using verified authentication tokens and role-based authorization.

Protected frontend requests include:

```http
Authorization: Bearer <token>
```

The backend verifies the token before allowing access to protected endpoints.

### User Roles

| Role     | Access                                    |
| -------- | ----------------------------------------- |
| Admin    | Full platform administration              |
| Operator | Assigned collection operations            |
| Customer | Personal collection requests and payments |

### Role Restrictions

- Public registration creates Customer accounts only.
- Only Admin can create Operator accounts.
- Users cannot modify their own roles.
- Customers cannot access Operator or Admin resources.
- Operators cannot access Admin resources.
- Users can only access their own private records unless authorized otherwise.

---

## 🔄 Collection Request Lifecycle

The backend manages the complete collection workflow through controlled status transitions.

```mermaid
flowchart TD
    A[REQUESTED] --> B[APPROVED]
    B --> C[SCHEDULED]
    C --> D[COLLECTED]
    D --> E[AWAITING_PAYMENT]
    E --> F[PAID]
    F --> G[COMPLETED]

    A --> H[REJECTED]
    B --> I[CANCELLED]
    C --> I
```

### Request Statuses

| Status           | Description                             |
| ---------------- | --------------------------------------- |
| REQUESTED        | Customer submitted a request            |
| APPROVED         | Admin approved and assigned an Operator |
| REJECTED         | Admin rejected the request              |
| SCHEDULED        | Operator confirmed pickup               |
| COLLECTED        | Actual waste quantities recorded        |
| AWAITING_PAYMENT | Final collection fee calculated         |
| PAID             | Payment successfully verified           |
| COMPLETED        | Waste processing completed              |
| CANCELLED        | Request cancelled before collection     |

### Payment Statuses

| Status  | Description                    |
| ------- | ------------------------------ |
| UNPAID  | Payment has not been completed |
| PENDING | Payment is being processed     |
| PAID    | Payment successfully verified  |
| FAILED  | Payment failed                 |

Request status and payment status are maintained separately.

---

## 💰 Collection Fee Calculation

The backend calculates the final collection fee using actual collected waste quantities and the unit prices saved when the customer created the request.

**Formula:**

```text
Final Collection Fee =
Σ (Actual Collected Weight × Saved Price per KG)
```

The backend is responsible for calculating and validating the final amount. Customers and Operators cannot arbitrarily modify the pricing.

---

## 💳 Payment Integration

Stripe is integrated to handle collection payments.

### Payment Workflow

1. Customer requests payment for an approved collection amount.
2. Backend creates a Stripe payment session.
3. Customer is redirected to the payment gateway.
4. Stripe processes the payment.
5. Backend verifies the payment through the appropriate server-side mechanism.
6. Verified transaction information is stored in MongoDB.
7. Payment status is updated.
8. Collection request status is updated accordingly.

### Payment Security

- Never trust frontend payment success messages.
- Verify transactions server-side.
- Prevent duplicate successful transactions.
- Handle failed and cancelled payments.
- Support payment retries.
- Maintain transaction records.

---

## 🤖 AI Waste Management Assistant

The backend integrates Google's Gemini API to provide an AI-powered recycling assistant.

The AI assistant supports:

- Waste category explanations.
- Waste classification suggestions based on descriptions.
- Recycling guidance.
- Waste reduction recommendations.
- Collection process instructions.
- General environmental awareness questions.

The Gemini API key is stored securely in environment variables and is never exposed to the frontend.

The assistant provides informational guidance and does not independently generate collection records, payment information, or platform statistics.

---

## 📚 API Documentation

The backend exposes REST API endpoints for the frontend application.

API functionality is organized around the following modules:

| Module         | Responsibilities                                |
| -------------- | ----------------------------------------------- |
| Authentication | Registration, login, session and token handling |
| Users          | Profile and user management                     |
| Categories     | Waste category management                       |
| Areas          | Collection service area management              |
| Operators      | Operator account management                     |
| Requests       | Waste collection request management             |
| Collections    | Pickup scheduling and actual collection records |
| Payments       | Payment sessions and transaction management     |
| Recycling      | Recycling and waste processing records          |
| Notifications  | User-specific notifications                     |
| Analytics      | Dashboard statistics and reports                |
| AI             | AI-powered recycling assistance                 |

**Production API Base URL:**

```text
https://smart-waste-server-beta.vercel.app
```

Refer to the actual route definitions and controllers in the source code for the complete endpoint list, request schemas, and response formats.

---

## ⚙️ Getting Started

### Prerequisites

Make sure you have:

- Node.js (LTS recommended)
- npm, Bun, or the package manager used by the project
- MongoDB Atlas account or local MongoDB installation
- Stripe account
- Google Cloud / Gemini API access
- ImageBB API key

### Installation

**1. Clone the repository**

```bash
git clone https://github.com/LutfunNaharNisha/smart-waste-server.git
```

**2. Navigate to the project directory**

```bash
cd smart-waste-server
```

**3. Install dependencies**

```bash
npm install
```

**4. Configure environment variables**

Create a `.env` file in the project root.

```env
# Server
PORT=5000
NODE_ENV=development

# Database
MONGODB_URI=your_mongodb_connection_string

# Better Auth
BETTER_AUTH_SECRET=your_secure_random_secret
BETTER_AUTH_URL=http://localhost:5000

# Google OAuth
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret

# Frontend
FRONTEND_URL=http://localhost:3000

# Stripe
STRIPE_SECRET_KEY=your_stripe_secret_key
STRIPE_WEBHOOK_SECRET=your_stripe_webhook_secret

# Gemini AI
GEMINI_API_KEY=your_gemini_api_key

# ImageBB
IMGBB_API_KEY=your_imgbb_api_key

# Initial Admin Setup
SETUP_SECRET=your_secure_setup_secret
```

Use the exact environment variable names expected by the implementation. Configure additional variables if required by the source code. Never commit actual credentials.

**5. Start the development server**

```bash
npm run dev
```

Use the available scripts in `package.json` if their names differ.

---

## 📁 Project Structure

The following illustrates a suggested modular organization. The actual repository structure may differ.

```text
smart-waste-server/
├── src/
│   ├── app/
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── user/
│   │   │   ├── category/
│   │   │   ├── area/
│   │   │   ├── operator/
│   │   │   ├── request/
│   │   │   ├── collection/
│   │   │   ├── payment/
│   │   │   ├── recycling/
│   │   │   ├── notification/
│   │   │   ├── analytics/
│   │   │   └── ai/
│   │   │
│   │   ├── middlewares/
│   │   ├── routes/
│   │   ├── config/
│   │   └── utils/
│   │
│   ├── app.ts
│   └── server.ts
│
├── .env.example
├── package.json
├── tsconfig.json
└── README.md
```

---

## 🗄️ Database Management

MongoDB is used as the primary database, with Mongoose handling schema definitions, validation, relationships, and database operations.

The database stores information related to:

- Users and authentication.
- Waste categories.
- Collection service areas.
- Collection requests.
- Operator assignments.
- Collection records.
- Payment transactions.
- Recycling records.
- Notifications.

MongoDB aggregation pipelines are used to generate dashboard statistics and business reports from actual database records.

---

## 🔒 Security & Validation

The backend implements security measures to protect application resources and maintain data integrity.

Key security considerations include:

- JWT verification.
- Role-based authorization.
- Resource ownership validation.
- Input validation.
- Secure password handling through Better Auth.
- Server-side payment verification.
- Duplicate transaction prevention.
- Environment-based secret management.
- CORS configuration.
- Collection and payment workflow validation.
- Protection against unauthorized role modification.

---

## 🚀 Deployment

The backend is deployed on **Vercel**.

**Production API:**

[https://smart-waste-server-beta.vercel.app/](https://smart-waste-server-beta.vercel.app/)

### Deployment Configuration

1. Import the backend repository into Vercel.
2. Configure the appropriate project root directory.
3. Add all required production environment variables.
4. Configure MongoDB Atlas network access.
5. Configure the production frontend URL in CORS.
6. Configure Google OAuth redirect URLs.
7. Configure Stripe webhook endpoints.
8. Deploy the application.

Ensure that production credentials and webhook secrets are kept private.

---

## 🔗 Related Repository

| Repository | Link                                                                         |
| ---------- | ---------------------------------------------------------------------------- |
| Backend    | [smart-waste-server](https://github.com/LutfunNaharNisha/smart-waste-server) |
| Frontend   | [smart-waste-client](https://github.com/LutfunNaharNisha/smart-waste-client) |

**Frontend Live Application:** [EcoCycle](https://smart-waste-client-gray.vercel.app/)

---

## 🌱 Project Goal

EcoCycle aims to improve waste collection operations, encourage recycling, reduce improper waste disposal, and promote environmental sustainability through a technology-driven waste management system.
