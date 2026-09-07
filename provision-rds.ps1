$awsPath = "C:\Program Files\Amazon\AWSCLIV2\aws.exe"

Write-Host "Getting default VPC..."
$vpcId = & $awsPath ec2 describe-vpcs --filters "Name=isDefault,Values=true" --query "Vpcs[0].VpcId" --output text

Write-Host "Checking Security Group..."
$sgName = "wrms-db-sg"
$sgId = ""
try {
    $sgId = & $awsPath ec2 describe-security-groups --group-names $sgName --query "SecurityGroups[0].GroupId" --output text 2>$null
} catch {
    Write-Host "Security group not found, will create it."
}

if (-not $sgId) {
    Write-Host "Creating Security Group..."
    $sgId = & $awsPath ec2 create-security-group --group-name $sgName --description "Allow PostgreSQL access" --vpc-id $vpcId --query "GroupId" --output text
    
    Write-Host "Adding inbound rule for port 5432..."
    & $awsPath ec2 authorize-security-group-ingress --group-id $sgId --protocol tcp --port 5432 --cidr 0.0.0.0/0
}

Write-Host "Security Group ID: $sgId"

$dbIdentifier = "wrms-pro-db"
$password = -join ((65..90) + (97..122) + (48..57) | Get-Random -Count 16 | % {[char]$_})

Write-Host "Checking if DB exists..."
$dbStatus = & $awsPath rds describe-db-instances --db-instance-identifier $dbIdentifier --query "DBInstances[0].DBInstanceStatus" --output text 2>$null

if (-not $dbStatus) {
    Write-Host "Creating RDS PostgreSQL Instance (this will take a while)..."
    & $awsPath rds create-db-instance `
        --db-instance-identifier $dbIdentifier `
        --db-instance-class db.t3.micro `
        --engine postgres `
        --master-username postgres `
        --master-user-password $password `
        --allocated-storage 20 `
        --vpc-security-group-ids $sgId `
        --publicly-accessible `
        --no-multi-az
} else {
    Write-Host "DB already exists or is creating. Current status: $dbStatus"
}

Write-Host "Waiting for DB to become available... (This takes about 10 minutes)"
& $awsPath rds wait db-instance-available --db-instance-identifier $dbIdentifier

Write-Host "DB is available! Fetching endpoint..."
$endpoint = & $awsPath rds describe-db-instances --db-instance-identifier $dbIdentifier --query "DBInstances[0].Endpoint.Address" --output text

Write-Host "Endpoint: $endpoint"

$creds = @{
    Endpoint = $endpoint
    Username = "postgres"
    Password = $password
    Database = "postgres"
}

$creds | ConvertTo-Json | Out-File "db-credentials.json"
Write-Host "Saved credentials to db-credentials.json"
