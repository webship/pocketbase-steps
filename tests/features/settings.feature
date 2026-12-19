@settings
Feature: The settings of the back end
  As a superuser of the back end
  I want to read how the collections and the site are set up, and see the mail and the logs work
  So that the app behaves as it was designed to

  Background:
    Given I am a logged in user with the "administrator" user

  Scenario: The fields of a collection
    When I open the settings of the collection "posts"
    Then the panel "Edit posts collection" should be open
    And the collection should have the field "title" of the kind "text"
    And the collection should have the field "status" of the kind "select"
    And the collection should have the field "category" of the kind "relation"
    And the collection should have the field "body" of the kind "editor"
    And the collection should have the field "featured" of the kind "bool"
    And the collection should have the field "cover" of the kind "file"
    When I close the panel
    Then no panel should be open

  Scenario: The API rules of a collection
    When I open the settings of the collection "posts"
    Then the "List/Search" rule should be "status = 'published' || @request.auth.id != ''"
    And the "View" rule should be "status = 'published' || @request.auth.id != ''"
    And the "Create" rule should be "@request.auth.collectionName = 'users'"
    And the "Update" rule should be "superusers only"
    And the "Delete" rule should be "superusers only"
    When I close the panel
    And I open the settings of the collection "categories"
    Then the "List/Search" rule should be "everyone"

  Scenario: The application settings
    When I open "Settings" in the main menu
    Then the dashboard should show the "Application settings" page
    And the "Application name" field should contain "Webship test app"
    When I open "Mail settings" in the settings menu
    Then the dashboard should show the "Mail settings" page

  Scenario: A test mail reaches the mail catcher
    When I send the test email "Password reset" to "tester@example.com"
    Then I should see the success message "Successfully sent test email."
    And a mail "Reset your" should reach "tester@example.com"

  Scenario: The logs list the requests
    When I open the collection "posts"
    Then the logs should list a request "GET /api/collections/posts/records"
    And the dashboard should show the "Logs" page
