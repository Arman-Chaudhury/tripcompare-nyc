// A second home for the site: static files on Azure Storage, plus an identity
// that lets this repo's main branch upload them. No keys or passwords.

param location string = resourceGroup().location
param repo string = 'Arman-Chaudhury/tripcompare-nyc'

var blobDataContributor = subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'ba92f5b4-2d11-453d-a403-e96b0029c9fe')

resource site 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: 'tripcompare${take(uniqueString(resourceGroup().id), 8)}'
  location: location
  sku: { name: 'Standard_LRS' }
  kind: 'StorageV2'
  properties: {
    allowBlobPublicAccess: false // the website endpoint is public without this
    allowSharedKeyAccess: false
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
  }
}

resource deployer 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: 'tripcompare-deployer'
  location: location

  resource github 'federatedIdentityCredentials' = {
    name: 'github-main'
    properties: {
      issuer: 'https://token.actions.githubusercontent.com'
      subject: 'repo:${repo}:ref:refs/heads/main'
      audiences: ['api://AzureADTokenExchange']
    }
  }
}

resource canUpload 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: site
  name: guid(site.id, deployer.id, blobDataContributor)
  properties: {
    principalId: deployer.properties.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: blobDataContributor
  }
}

output account string = site.name
output url string = site.properties.primaryEndpoints.web
output clientId string = deployer.properties.clientId
