# 🌫️ Fogline AWS – AI-Powered Highway Safety Co-Pilot

**Fogline** is an AI-powered highway safety co-pilot designed to help travelers make safer decisions during dense fog conditions.

It uses AI agents and AWS cloud services to identify verified roadside stops, reject outdated safety reports, provide real-time travel assistance, and send intelligent emergency alerts to family members.

## 🚨 Problem Statement

Dense fog on highways creates dangerous driving conditions. Travelers often face:
- Poor visibility and uncertainty about road conditions.
- Outdated or unreliable information about nearby roadside facilities.
- Difficulty communicating with family during network disruptions.
- Delayed emergency notifications.
- Repeated alerts that can overwhelm emergency contacts.

## 💡 Our Solution

Fogline provides an intelligent safety companion that:

- **AI-Powered Assistance:** Uses Strands Agents to provide contextual highway safety recommendations.
- **Verified Stop Discovery:** Identifies recently reported open roadside facilities and rejects stale reports.
- **Visibility Monitoring:** Provides visibility information for the current highway segment.
- **Smart Family Alerts:** Sends notifications while preventing duplicate alerts and unnecessary notifications.
- **Offline Support:** Queues user requests during network interruptions and synchronizes when connectivity returns.
- **Dead-Man's Switch:** Detects missing trip heartbeats and triggers safety notifications when configured conditions are met.

## 🏗️ Technology Stack

| Component | Technology |
|---|---|
| AI Agent | Strands Agents |
| Backend | Python |
| Frontend | React + Vite |
| Database | Amazon DynamoDB |
| Compute | AWS Lambda |
| API | Amazon API Gateway |
| Notifications | Amazon SNS |
| Scheduling | Amazon EventBridge |
| Hosting | AWS Amplify |
| Voice Input | Web Speech API |

## 🏛️ Architecture

The system connects a React-based highway simulator to an AWS-powered backend. The Strands Agent uses dedicated tools to retrieve visibility information, identify verified stops, and manage family alerts.

## 📂 Project Structure

```text
fogline-aws/
├── backend/
│   ├── agent.py
│   ├── handler.py
│   ├── seed_data.py
│   └── requirements.txt
├── frontend/
├── README.md
└── .gitignore
```

## 🚀 Current Development Status

- [x] Project concept finalized
- [x] Repository created
- [ ] AWS infrastructure setup
- [ ] DynamoDB integration
- [ ] Strands Agent implementation
- [ ] Lambda and API Gateway integration
- [ ] SNS notification system
- [ ] EventBridge heartbeat monitoring
- [ ] React frontend development
- [ ] Offline simulation and synchronization
- [ ] AWS Amplify deployment
- [ ] End-to-end testing and demo

## 🎯 Goal

Build a reliable, intelligent and accessible highway safety companion that helps travelers make informed decisions during fog-related emergencies.

---

**Built with ❤️ using AWS and AI**

