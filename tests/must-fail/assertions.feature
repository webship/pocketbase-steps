@must-fail
Feature: Assertions that must fail
  Each scenario asserts what the site is not. tests/check-must-fail.js runs them and checks that each one fails with
  its message and a hint, so a step that would pass anywhere is caught.

  Scenario: The session is not another account's
    Fails with: The session is not the "administrator" account's: the dashboard has no session.
    Given I am not logged in
    Then I should be logged in as "administrator"

  Scenario: A right password is not refused
    Fails with: The login was not refused with "Invalid login credentials.": the site knows the session as administrator@example.com.
    Given I am not logged in
    When I log in with the "administrator" user
    Then the login should be refused with "Invalid login credentials."

  Scenario: A visitor's page is not a logged-in one
    Fails with: The page shows the login form.
    Given I am not logged in
    When I go to the dashboard
    Then I should not see the login form

  Scenario: No mail was sent
    Fails with: No mail "Reset your" reached nobody@example.com during the scenario
    Given I am not logged in
    Then a mail "Reset your" should reach "nobody@example.com"

  Scenario: The sidebar does not list a collection the site does not have
    Fails with: The sidebar does not list the collection "articles"; it lists "users", "categories", "posts".
    Given I am a logged in user with the "administrator" user
    Then the sidebar should list the collection "articles"

  Scenario: A collection the site does not have does not open
    Fails with: The sidebar has no collection "articles"; it lists "users", "categories", "posts".
    Given I am a logged in user with the "administrator" user
    When I open the collection "articles"

  Scenario: The main menu has no such page
    Fails with: The main menu has no "Reports"; it has "Collections", "Logs", "Settings".
    Given I am a logged in user with the "administrator" user
    When I open "Reports" in the main menu

  Scenario: The list does not show a record it does not have
    Fails with: The records list shows no record with "Webship test not there"
    Given I am a logged in user with the "administrator" user
    When I open the collection "posts"
    Then the records list should show a record with "Webship test not there"

  Scenario: The list does not have another count
    Fails with: The records list found 6 records, not 5
    Given I am a logged in user with the "administrator" user
    When I open the collection "posts"
    Then the records list should show 5 records

  Scenario: A cell does not hold another value
    Fails with: The record with "Getting started" shows "published" in the column "status", not "draft".
    Given I am a logged in user with the "administrator" user
    When I open the collection "posts"
    Then the record with "Getting started" should show "draft" in the column "status"

  Scenario: The list has no such column
    Fails with: The records list has no column "headline"
    Given I am a logged in user with the "administrator" user
    When I open the collection "posts"
    Then the column "headline" should read "Getting started"

  Scenario: A field does not hold another value
    Fails with: The field "status" holds "published", not "draft".
    Given I am a logged in user with the "administrator" user
    When I open the collection "posts"
    And I open the record with "Getting started"
    Then the record field "status" should hold "draft"

  Scenario: A select field has no such option
    Fails with: The field "status" has no option "archived"; it has "draft", "published".
    Given I am a logged in user with the "administrator" user
    When I open the collection "posts"
    And I start a new record
    And I choose "archived" in the record field "status"

  Scenario: A field with no error shows none
    Fails with: The field "title" shows no error.
    Given I am a logged in user with the "administrator" user
    When I open the collection "posts"
    And I open the record with "Getting started"
    Then the record field "title" should show the error "Cannot be blank."

  Scenario: No message was shown
    Fails with: The dashboard showed no success message "Successfully created posts"; it showed none.
    Given I am a logged in user with the "administrator" user
    When I open the collection "posts"
    Then I should see the success message "Successfully created posts"

  Scenario: No panel is open
    Fails with: No panel is open, not "Edit posts record".
    Given I am a logged in user with the "administrator" user
    When I open the collection "posts"
    Then the panel "Edit posts record" should be open

  Scenario: A field is not of another kind
    Fails with: The field "title" is of the kind "text", not "number".
    Given I am a logged in user with the "administrator" user
    When I open the settings of the collection "posts"
    Then the collection should have the field "title" of the kind "number"

  Scenario: A rule is not another
    Fails with: The "Update" rule is "superusers only", not "everyone".
    Given I am a logged in user with the "administrator" user
    When I open the settings of the collection "posts"
    Then the "Update" rule should be "everyone"

  Scenario: A visitor does not see the drafts
    Fails with: A visitor sees 4 records of "posts" through the site's API, not 6.
    Then a visitor should see 6 records of "posts"

  Scenario: A visitor may not read a draft
    Fails with: A visitor cannot read the record with "An unfinished guide" in "posts": the site's API answered 404
    Then a visitor should be able to read the record with "An unfinished guide" in "posts"

  Scenario: A refused request is not accepted
    Fails with: The site's API refused it (a visitor creates a record in "posts"): 400
    When a visitor creates a record in "posts" through the API with:
      | title  | Webship test from a visitor |
      | status | draft                       |
    Then the API should accept it
